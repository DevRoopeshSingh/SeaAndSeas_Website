/**
 * Sea & Seas Shipping Private Limited
 * Form RPS 01-A - Seafarer Comprehensive Bio-Data & Application Logic
 * Pure ES6+ Vanilla JavaScript - Zero External Dependencies
 */

(function () {
  'use strict';

  // Constants & Storage Keys
  const STORAGE_KEY = 'seaandseas_rps01a_draft';
  const TOTAL_STEPS = 8;
  let currentStep = 1;
  let schema = null;
  let isSubmitting = false;
  let isCompleted = false;
  let photoVerified = false;
  let signatureVerified = false;
  let cvInvalidAttempt = false;
  let currentSigPad = null;
  let appSettings = {
    enable_applicant_photo: false,
    enable_applicant_signature: false
  };

  async function loadAppSettings() {
    try {
      const res = await fetch('/api.php?route=settings');
      if (res.ok) {
        const data = await res.json();
        if (data && data.settings) {
          appSettings = { ...appSettings, ...data.settings };
        }
      }
    } catch {
      // Default remains false for both
    }
    applyAppSettings();
  }

  const SENSITIVE_DRAFT_EXCLUDE = new Set([
    '_hp_trap',
    'signature_data',
    'bank_account_no',
    'bank_ifsc',
    'nri_account_no',
    'nri_ifsc_swift',
    'last_drawn_wages',
    'expected_wages'
  ]);

  function applyAppSettings() {
    const secPhotoTitle = document.getElementById('secPhotoTitle');
    const photoCard = document.getElementById('photoUploadCard');
    const secGeneralIdTitle = document.getElementById('secGeneralIdTitle');
    const secPhysicalTitle = document.getElementById('secPhysicalTitle');
    if (!appSettings.enable_applicant_photo) {
      if (secPhotoTitle) secPhotoTitle.style.display = 'none';
      if (photoCard) photoCard.style.display = 'none';
      if (secGeneralIdTitle) secGeneralIdTitle.textContent = '2. General Identification';
      if (secPhysicalTitle) secPhysicalTitle.textContent = '3. Physical & Safety Gear Measurements';
    } else {
      if (secPhotoTitle) secPhotoTitle.style.display = 'block';
      if (photoCard) photoCard.style.display = 'flex';
      if (secGeneralIdTitle) secGeneralIdTitle.textContent = '3. General Identification';
      if (secPhysicalTitle) secPhysicalTitle.textContent = '4. Physical & Safety Gear Measurements';
      if (typeof window !== 'undefined' && window.FaceDetectorEngine && typeof window.FaceDetectorEngine.init === 'function') {
        window.FaceDetectorEngine.init();
      }
    }

    const secSigTitle = document.getElementById('secSigTitle');
    const sigCard = document.getElementById('signatureCard');
    if (!appSettings.enable_applicant_signature) {
      if (secSigTitle) secSigTitle.style.display = 'none';
      if (sigCard) sigCard.style.display = 'none';
    } else {
      if (secSigTitle) secSigTitle.style.display = 'block';
      if (sigCard) sigCard.style.display = 'block';
    }
  }

  const KEY_STORAGE = 'seaandseas_application_retry_key';
  function newSubmissionKey() {
    return crypto.randomUUID ? crypto.randomUUID() : Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2,'0')).join('');
  }
  let submissionKey = newSubmissionKey();
  try { submissionKey = sessionStorage.getItem(KEY_STORAGE) || submissionKey; sessionStorage.setItem(KEY_STORAGE, submissionKey); } catch { /* In-memory retry still works when tab storage is disabled. */ }

  // DOM Elements
  const form = document.getElementById('rpsApplicationForm');
  const wizardNav = document.getElementById('wizardStepsNav');
  const draftStatusEl = document.getElementById('draftStatusText');
  const draftIndicator = document.getElementById('draftIndicator');
  const clearDraftBtn = document.getElementById('clearDraftBtn');
  const prevBtn = document.getElementById('prevStepBtn');
  const nextBtn = document.getElementById('nextStepBtn');
  const submitBtn = document.getElementById('submitAppBtn');
  const printBioBtn = document.getElementById('printBioBtn');
  const appAlertBox = document.getElementById('appAlertBox');

  // Dynamic Table Bodies
  const familyTableBody = document.getElementById('familyTableBody');
  const seaServiceTableBody = document.getElementById('seaServiceTableBody');
  const eduTableBody = document.getElementById('eduTableBody');

  const STEP_TITLES = [
    'Position & Personal',
    'Family & Medical',
    'Travel & Academics',
    'Flag Documents & Licences',
    'STCW & Certifications',
    'Sea Service (10 Yrs)',
    'Technical Experience',
    'Bank & Declaration'
  ];

  /* ==========================================================================
     1. INITIALIZATION & DRAFT RESTORATION
     ========================================================================== */
  document.addEventListener('DOMContentLoaded', async () => {
    try {
      const response = await fetch('/js/application-schema.json?v=20261110_2');
      if (!response.ok) throw new Error('Schema unavailable');
      schema = await response.json();
      Object.entries(schema.fields).forEach(([name, spec]) => {
        form.querySelectorAll(`[name="${name}"]`).forEach(input => {
          const isTextLike = ['text', 'email', 'tel', 'account', 'ifsc', 'bank_code'].includes(spec.type) && input.tagName?.toLowerCase() !== 'select' && input.type !== 'date' && input.type !== 'radio' && input.type !== 'checkbox';
          if (isTextLike) input.maxLength = spec.max;
          input.required = Boolean(spec.required);
        });
      });
      document.querySelectorAll('[data-add-repeat]').forEach(button => button.addEventListener('click', () => {
        addExtraRow(button.dataset.addRepeat); scheduleAutosave();
      }));
      Object.keys(schema.repeats).filter(k => ['visas', 'certificates', 'licences'].includes(k)).forEach(addExtraRow);
      await loadAppSettings();
    } catch {
      showAlert('The form configuration could not load. Refresh before submitting.', 'error');
      if (nextBtn) nextBtn.disabled = true;
      if (submitBtn) submitBtn.disabled = true;
      return;
    }
    initStepNavigation();
    initDynamicTables();
    initFieldListeners();
    initPhotoVerification();
    initSignatureComponent();
    const restoredStep = restoreDraft();
    checkConditionalReveals();
    initCalculationListeners();
    showStep(restoredStep || 1);
  });

  /* ==========================================================================
     2. STEP NAVIGATION & VALIDATION
     ========================================================================== */
  function showStep(stepIndex) {
    if (isCompleted) return;
    if (stepIndex < 1 || stepIndex > TOTAL_STEPS) return;
    currentStep = stepIndex;

    // Toggle Step Visibility
    document.querySelectorAll('.step-content').forEach((el) => {
      const stepNum = parseInt(el.getAttribute('data-step'), 10);
      el.style.display = stepNum === currentStep ? 'block' : 'none';
    });

    // Update Wizard Navigation Buttons (Active, Completed Checkmark, and Inactive Dimmed)
    document.querySelectorAll('.wizard-step-btn').forEach((btn) => {
      const stepNum = parseInt(btn.getAttribute('data-step-target'), 10);
      const numSpan = btn.querySelector('.step-num');
      btn.classList.remove('active', 'completed');

      if (stepNum === currentStep) {
        btn.classList.add('active');
        btn.setAttribute('aria-current', 'step');
        btn.setAttribute('aria-selected', 'true');
        if (numSpan) numSpan.textContent = stepNum;
      } else if (stepNum < currentStep) {
        btn.classList.add('completed');
        btn.removeAttribute('aria-current');
        btn.setAttribute('aria-selected', 'false');
        if (numSpan) numSpan.textContent = '✓';
      } else {
        btn.removeAttribute('aria-current');
        btn.setAttribute('aria-selected', 'false');
        if (numSpan) numSpan.textContent = stepNum;
      }
    });

    // Update Mobile Stepper Card
    const mobCur = document.getElementById('mobileStepCurrent');
    const mobTitle = document.getElementById('mobileStepTitle');
    const mobSelect = document.getElementById('mobileStepSelect');
    const mobFill = document.getElementById('mobileProgressFill');

    if (mobCur) mobCur.textContent = currentStep;
    if (mobTitle) mobTitle.textContent = STEP_TITLES[currentStep - 1] || '';
    if (mobSelect) mobSelect.value = String(currentStep);
    if (mobFill) mobFill.style.width = `${(currentStep / TOTAL_STEPS) * 100}%`;

    // Control Footer Buttons
    if (prevBtn) {
      prevBtn.style.display = currentStep === 1 ? 'none' : 'inline-flex';
    }
    if (nextBtn) {
      nextBtn.style.display = currentStep === TOTAL_STEPS ? 'none' : 'inline-flex';
      if (currentStep < TOTAL_STEPS) {
        nextBtn.innerHTML = `Save &amp; Continue to Step ${currentStep + 1} →`;
      }
    }
    if (submitBtn) {
      submitBtn.style.display = currentStep === TOTAL_STEPS ? 'inline-flex' : 'none';
    }

    if (currentStep === 8 && currentSigPad && typeof currentSigPad.resize === 'function') {
      currentSigPad.resize();
    }

    // Scroll to top of card smoothly
    const card = document.querySelector('.apply-card');
    if (card) {
      card.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }

  function clearStepValidationMarks(container) {
    if (!container) return;
    container.querySelectorAll('.field-invalid').forEach((el) => {
      el.classList.remove('field-invalid');
      el.removeAttribute('aria-invalid');
    });
  }

  function validateCvSelection(file) {
    if (!file) {
      return { ok: false, reason: cvInvalidAttempt ? 'invalid' : 'missing' };
    }
    const tooBig = file.size > 10 * 1024 * 1024;
    const badExt = !/\.(pdf|doc|docx)$/i.test(file.name);
    if (tooBig || badExt) {
      return { ok: false, reason: 'invalid' };
    }
    return { ok: true };
  }

  function validateStep8(currentContainer) {
    const checklist = [];
    const checkedKeys = new Set();
    let firstTarget = null;
    let firstFocus = null;
    let fieldCount = 0;
    let firstSchemaMsg = '';

    const recordTarget = (visualEl, focusEl) => {
      if (!firstTarget && visualEl) firstTarget = visualEl;
      if (!firstFocus && focusEl && focusEl.type !== 'hidden') firstFocus = focusEl;
    };

    const labelFor = (input, key) => {
      if (key === 'declaration_truth') return 'True & Accurate Disclosure consent';
      if (key === 'declaration_social_media') return 'Social Media & Grievance consent';
      if (key === 'declaration_zero_fee') return 'Confirmation of Zero Fees consent';
      const inputId = input?.id || input?.getAttribute?.('id');
      const lbl = inputId ? document.querySelector(`label[for="${inputId}"]`) : null;
      if (lbl) return lbl.textContent.replace(/\s*\*\s*$/, '').replace(/\s+/g, ' ').trim();
      return schema?.fields?.[key]?.label || key.replaceAll('_', ' ');
    };

    if (schema) {
      const errors = ApplicationValidation.validate(collectData(), schema, 8);
      for (const [key, msg] of Object.entries(errors)) {
        if (key === 'cv_file') continue;
        const input = form.querySelector(`[name="${key}"]`);
        checkedKeys.add(key);
        fieldCount++;
        if (!firstSchemaMsg) firstSchemaMsg = msg;
        if (input) {
          input.classList.add('field-invalid');
          input.setAttribute('aria-invalid', 'true');
          recordTarget(input, input);
        }
        checklist.push(labelFor(input, key));
      }
    }

    if (currentContainer) {
      currentContainer.querySelectorAll('input[required], select[required], textarea[required]').forEach((input) => {
        if (input.name === 'cv_file' || input.id === 'cvFile' || (input.name && checkedKeys.has(input.name))) return;
        const ok = input.type === 'checkbox'
          ? input.checked
          : Boolean(input.value.trim() && input.checkValidity());
        if (!ok) {
          fieldCount++;
          input.classList.add('field-invalid');
          input.setAttribute('aria-invalid', 'true');
          recordTarget(input, input);
          checklist.push(labelFor(input, input.name || input.id));
        }
      });
    }

    // Check CV upload
    const cvFileInput = document.getElementById('cvFile');
    const fileDropBox = document.getElementById('fileDropBox');
    const cvCheck = validateCvSelection(cvFileInput?.files && cvFileInput.files[0]);
    const cvMissingOrInvalid = !cvCheck.ok;
    if (cvMissingOrInvalid) {
      (fileDropBox || cvFileInput)?.classList.add('field-invalid');
      cvFileInput?.setAttribute('aria-invalid', 'true');
      checklist.push(cvCheck.reason === 'invalid' ? 'Valid CV / Resume (PDF, DOC, or DOCX up to 10 MB)' : 'CV / Resume file');
      recordTarget(fileDropBox || cvFileInput, cvFileInput);
    }

    // Check official signature when enabled
    let sigMissing = false;
    if (appSettings.enable_applicant_signature) {
      const sigCard = document.getElementById('signatureCard');
      const sigDataInput = document.getElementById('signatureData');
      const sigData = sigDataInput?.value?.trim();
      if (!signatureVerified || !sigData) {
        sigMissing = true;
        sigCard?.classList.add('field-invalid');
        sigDataInput?.setAttribute('aria-invalid', 'true');
        checklist.push('Signature not verified');
        const sigFocus = document.getElementById('tabDrawSig') || document.getElementById('signatureFile');
        recordTarget(sigCard, sigFocus);
      }
    }

    if (fieldCount === 0 && !cvMissingOrInvalid && !sigMissing) {
      hideAlert();
      return true;
    }

    let message;
    if (fieldCount === 0 && cvMissingOrInvalid && !sigMissing) {
      message = cvCheck.reason === 'invalid'
        ? 'Unsupported CV format or file exceeds 10 MB. Please upload a PDF, DOC, or DOCX file up to 10 MB.'
        : 'Please upload your CV / Resume (PDF, DOC, or DOCX, max 10 MB) before submitting Form RPS 01-A.';
    } else if (fieldCount === 0 && !cvMissingOrInvalid && sigMissing) {
      message = 'Please draw and verify your signature in the signature box before submitting Form RPS 01-A.';
    } else if (checklist.length > 1 || cvMissingOrInvalid || sigMissing) {
      message = `Submission stopped: please attach your CV/Resume, verify your signature, and complete all required (*) fields marked below.\nMissing: ${checklist.join('; ')}`;
    } else {
      message = firstSchemaMsg || '⚠️ Please complete all required (*) fields marked below.';
    }

    showAlert(message, 'error');
    if (firstTarget && typeof firstTarget.scrollIntoView === 'function') {
      firstTarget.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    if (firstFocus && typeof firstFocus.focus === 'function') {
      firstFocus.focus();
    }
    return false;
  }

  function validateStep(stepIndex) {
    const currentContainer = document.querySelector(`.step-content[data-step="${stepIndex}"]`);
    clearStepValidationMarks(currentContainer);

    if (stepIndex === 8) {
      return validateStep8(currentContainer);
    }

    if (schema) {
      const errors = ApplicationValidation.validate(collectData(), schema, stepIndex);
      if (Object.keys(errors).length) { displayErrors(errors); return false; }
    }
    if (!currentContainer) return true;

    // Step 1: Strict Photo Verification (when enabled)
    if (appSettings.enable_applicant_photo && stepIndex === 1) {
      const photoInput = document.getElementById('applicantPhoto');
      if (photoInput && (!photoInput.files || photoInput.files.length === 0 || !photoVerified)) {
        const photoCard = document.getElementById('photoUploadCard');
        photoCard?.classList.add('field-invalid');
        photoInput.setAttribute('aria-invalid', 'true');
        showAlert('⚠️ Please upload an applicant passport photograph with a clearly visible human face before proceeding to Step 2.', 'error');
        photoCard?.scrollIntoView({ behavior: 'smooth', block: 'center' });
        return false;
      }
    }

    // Check all required inputs in this step
    const requiredInputs = currentContainer.querySelectorAll('input[required], select[required], textarea[required]');
    let isValid = true;
    let firstInvalid = null;

    requiredInputs.forEach((input) => {
      // Check radios
      if (input.type === 'radio') {
        const name = input.name;
        const checked = currentContainer.querySelector(`input[name="${name}"]:checked`);
        if (!checked) {
          isValid = false;
          if (!firstInvalid) firstInvalid = input;
          input.closest('.toggle-card, .radio-group')?.classList.add('field-invalid');
          input.setAttribute('aria-invalid', 'true');
        } else {
          input.closest('.toggle-card, .radio-group')?.classList.remove('field-invalid');
          input.removeAttribute('aria-invalid');
        }
      } else if (input.type === 'checkbox') {
        if (!input.checked) {
          isValid = false;
          if (!firstInvalid) firstInvalid = input;
          input.classList.add('field-invalid');
          input.setAttribute('aria-invalid', 'true');
        } else {
          input.classList.remove('field-invalid');
          input.removeAttribute('aria-invalid');
        }
      } else if (input.type === 'file') {
        const dropBox = input.id === 'cvFile' ? document.getElementById('fileDropBox') : null;
        if (!input.files || input.files.length === 0 || !input.checkValidity()) {
          isValid = false;
          (dropBox || input).classList.add('field-invalid');
          input.setAttribute('aria-invalid', 'true');
          if (!firstInvalid) firstInvalid = input;
        } else {
          (dropBox || input).classList.remove('field-invalid');
          input.removeAttribute('aria-invalid');
        }
      } else {
        // Text, Select, Date, Tel, Email
        if (!input.value.trim() || !input.checkValidity()) {
          isValid = false;
          input.classList.add('field-invalid');
          input.setAttribute('aria-invalid', 'true');
          if (!firstInvalid) firstInvalid = input;
        } else {
          // Specific format validations
          if (input.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.value.trim())) {
            isValid = false;
            input.classList.add('field-invalid');
            input.setAttribute('aria-invalid', 'true');
            if (!firstInvalid) firstInvalid = input;
          } else {
            input.classList.remove('field-invalid');
            input.removeAttribute('aria-invalid');
          }
        }
      }
    });

    if (!isValid && firstInvalid) {
      firstInvalid.focus();
      showAlert('⚠️ Please fill out all required fields before proceeding to the next step.', 'error');
    } else {
      hideAlert();
    }

    return isValid;
  }

  function navigateToStep(targetStep) {
    if (isNaN(targetStep) || targetStep < 1 || targetStep > TOTAL_STEPS || targetStep === currentStep) return;
    if (targetStep < currentStep) {
      showStep(targetStep);
      saveDraft();
      return;
    }
    for (let step = currentStep; step < targetStep; step++) {
      if (!validateStep(step)) {
        if (step !== currentStep) showStep(step);
        validateStep(step);
        return;
      }
    }
    showStep(targetStep);
    saveDraft();
  }

  function initStepNavigation() {
    // Next Step Button
    if (nextBtn) {
      nextBtn.addEventListener('click', () => {
        if (validateStep(currentStep)) {
          showStep(currentStep + 1);
          saveDraft();
        }
      });
    }

    // Previous Step Button
    if (prevBtn) {
      prevBtn.addEventListener('click', () => {
        showStep(currentStep - 1);
        saveDraft();
      });
    }

    // Wizard Step Nav Buttons (validate all intermediate steps on forward jumps)
    if (wizardNav) {
      wizardNav.addEventListener('click', (e) => {
        const btn = e.target.closest('.wizard-step-btn');
        if (!btn) return;
        const targetStep = parseInt(btn.getAttribute('data-step-target'), 10);
        navigateToStep(targetStep);
      });

      wizardNav.addEventListener('keydown', (e) => {
        const btn = e.target.closest('.wizard-step-btn');
        if (!btn) return;
        const tabs = Array.from(wizardNav.querySelectorAll('.wizard-step-btn'));
        const idx = tabs.indexOf(btn);
        let nextIdx = -1;
        if (e.key === 'ArrowRight') nextIdx = (idx + 1) % tabs.length;
        else if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + tabs.length) % tabs.length;
        else if (e.key === 'Home') nextIdx = 0;
        else if (e.key === 'End') nextIdx = tabs.length - 1;
        if (nextIdx >= 0) {
          e.preventDefault();
          tabs[nextIdx].focus();
        }
      });
    }

    // Mobile Step Jump Select
    const mobSelect = document.getElementById('mobileStepSelect');
    if (mobSelect) {
      mobSelect.addEventListener('change', () => {
        const targetStep = parseInt(mobSelect.value, 10);
        mobSelect.value = String(currentStep);
        navigateToStep(targetStep);
      });
    }

    // Print Bio-Data Button
    if (printBioBtn) {
      printBioBtn.addEventListener('click', () => {
        window.print();
      });
    }
  }

  /* ==========================================================================
     3. DRAFT PERSISTENCE (AUTOSAVE & RESTORE)
     ========================================================================== */
  let autosaveTimer = null;

  function scheduleAutosave() {
    if (isCompleted) return;
    if (draftIndicator) draftIndicator.classList.add('saving');
    const footerInd = document.getElementById('footerDraftIndicator');
    if (footerInd) footerInd.classList.add('saving');

    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(() => {
      saveDraft();
    }, 1500);
  }

  function saveDraft() {
    if (!form || isCompleted) return;
    try {
      const data = {};
      const elements = form.querySelectorAll('input, select, textarea');

      elements.forEach((el) => {
        if (!el.name || el.type === 'file' || SENSITIVE_DRAFT_EXCLUDE.has(el.name)) return;

        if (el.type === 'checkbox') {
          data[el.name] = el.checked;
        } else if (el.type === 'radio') {
          if (el.checked) {
            data[el.name] = el.value;
          }
        } else {
          data[el.name] = el.value;
        }
      });

      // Save dynamic table counts and active step
      data._familyRowCount = familyTableBody ? familyTableBody.children.length : 0;
      data._seaServiceRowCount = seaServiceTableBody ? seaServiceTableBody.children.length : 0;
      data._eduRowCount = eduTableBody ? eduTableBody.children.length : 0;
      data._currentStep = currentStep;
      data._savedAt = new Date().toISOString();

      for (const group of ['visas', 'certificates', 'licences']) data['_'+group+'RowCount'] = document.getElementById(group+'TableBody')?.children.length || 0;
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(data));

      if (draftIndicator) draftIndicator.classList.remove('saving');
      const footerInd = document.getElementById('footerDraftIndicator');
      if (footerInd) footerInd.classList.remove('saving');

      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      if (draftStatusEl) draftStatusEl.textContent = `Draft saved in this tab (${timeStr})`;
      const footerStatus = document.getElementById('footerDraftStatus');
      if (footerStatus) footerStatus.textContent = `Draft auto-saved (${timeStr})`;
    } catch (e) {
      console.warn('[RPS 01-A] Could not save tab draft', e);
    }
  }

  function restoreDraft() {
    if (!form) return 1;
    try {
      localStorage.removeItem(STORAGE_KEY);
      const raw = sessionStorage.getItem(STORAGE_KEY);
      if (!raw) return 1;

      const data = JSON.parse(raw);
      if (!data || typeof data !== 'object') return 1;

      function syncBodyRowCount(body, targetCount, addFn) {
        if (!body) return;
        while (body.children.length > targetCount) {
          const last = body.children[body.children.length - 1];
          if (!last) break;
          body.removeChild(last);
        }
        while (typeof addFn === 'function' && body.children.length < targetCount) {
          const prevLen = body.children.length;
          addFn();
          if (body.children.length === prevLen) break;
        }
      }

      // Restore dynamic rows first (adding or trimming pre-populated HTML rows to match saved count)
      if (typeof data._seaServiceRowCount === 'number' && seaServiceTableBody) {
        syncBodyRowCount(seaServiceTableBody, Math.min(10, Math.max(1, data._seaServiceRowCount)), addSeaServiceRow);
      }
      if (typeof data._familyRowCount === 'number' && familyTableBody) {
        syncBodyRowCount(familyTableBody, Math.min(12, Math.max(1, data._familyRowCount)), addFamilyRow);
      }
      if (typeof data._eduRowCount === 'number' && eduTableBody) {
        syncBodyRowCount(eduTableBody, Math.min(12, Math.max(1, data._eduRowCount)), addEduRow);
      }

      for (const group of ['visas', 'certificates', 'licences']) {
        const body = document.getElementById(group + 'TableBody');
        const targetCount = Math.min(schema.repeats[group].max, Math.max(1, data['_' + group + 'RowCount'] || 1));
        syncBodyRowCount(body, targetCount, () => addExtraRow(group));
      }

      // Populate elements (skipping files and excluded sensitive fields)
      const elements = form.querySelectorAll('input, select, textarea');
      elements.forEach((el) => {
        if (!el.name || el.type === 'file' || SENSITIVE_DRAFT_EXCLUDE.has(el.name)) return;

        if (data[el.name] !== undefined) {
          if (el.type === 'checkbox') {
            el.checked = Boolean(data[el.name]);
          } else if (el.type === 'radio') {
            if (el.value === data[el.name]) {
              el.checked = true;
            }
          } else {
            el.value = data[el.name];
          }
        }
      });

      // Calculate total sea-time durations
      recalculateAllSeaTimes();

      // Trigger condition reveals
      checkConditionalReveals();

      if (draftStatusEl && data._savedAt) {
        const savedDate = new Date(data._savedAt);
        const timeStr = savedDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
        draftStatusEl.textContent = `Draft restored (${timeStr}) — re-attach files & bank details before submitting`;
      }
      return (typeof data._currentStep === 'number' && data._currentStep >= 1 && data._currentStep <= TOTAL_STEPS) ? data._currentStep : 1;
    } catch (e) {
      console.warn('[RPS 01-A] Error restoring tab draft', e);
      return 1;
    }
  }

  function resetDynamicTableRows(body, defaultCount) {
    if (!body) return;
    while (body.children.length > defaultCount) {
      const last = body.children[body.children.length - 1];
      if (!last) break;
      body.removeChild(last);
    }
    reindexTable(body);
  }

  if (clearDraftBtn) {
    clearDraftBtn.addEventListener('click', () => {
      if (isCompleted) return;
      if (confirm('Are you sure you want to clear your saved draft and reset the form?')) {
        clearTimeout(autosaveTimer);
        submissionKey = newSubmissionKey();
        try { sessionStorage.removeItem(STORAGE_KEY); sessionStorage.setItem(KEY_STORAGE, submissionKey); } catch { /* Storage may be disabled. */ }

        resetDynamicTableRows(familyTableBody, 1);
        resetDynamicTableRows(eduTableBody, 2);
        resetDynamicTableRows(seaServiceTableBody, 3);
        reindexSeaServiceRows();
        for (const group of ['visas', 'certificates', 'licences']) {
          resetDynamicTableRows(document.getElementById(group + 'TableBody'), 1);
        }

        form.reset();
        form.querySelectorAll('.field-invalid').forEach((el) => {
          el.classList.remove('field-invalid');
          el.removeAttribute('aria-invalid');
        });

        // Reset passport photo state & preview
        photoVerified = false;
        const photoImg = document.getElementById('photoPreviewImg');
        if (photoImg) { photoImg.removeAttribute('src'); photoImg.style.display = 'none'; }
        const photoPlaceholder = document.getElementById('photoPlaceholder');
        if (photoPlaceholder) photoPlaceholder.style.display = 'flex';
        const photoFileMeta = document.getElementById('photoFileMeta');
        if (photoFileMeta) photoFileMeta.style.display = 'none';
        const removePhotoBtn = document.getElementById('removePhotoBtn');
        if (removePhotoBtn) removePhotoBtn.style.display = 'none';
        const photoBtnLabel = document.getElementById('photoBtnLabel');
        if (photoBtnLabel) photoBtnLabel.textContent = 'Choose Passport Photo';
        const photoBadge = document.getElementById('photoStatusBadge');
        if (photoBadge) photoBadge.className = 'status-indicator status-pending';
        const photoIcon = document.getElementById('photoStatusIcon');
        if (photoIcon) photoIcon.textContent = '⚪';
        const photoMsg = document.getElementById('photoStatusMsg');
        if (photoMsg) photoMsg.textContent = 'No photo selected. Upload is required to advance to Step 2.';
        const photoFrame = document.getElementById('photoPreviewFrame');
        if (photoFrame) photoFrame.classList.remove('has-photo', 'has-error');

        // Reset signature state, canvas & hidden value (form.reset does not clear hidden inputs)
        signatureVerified = false;
        const sigDataInput = document.getElementById('signatureData');
        if (sigDataInput) sigDataInput.value = '';
        if (currentSigPad && typeof currentSigPad.clear === 'function') currentSigPad.clear(true);
        const sigPreviewImg = document.getElementById('sigUploadPreviewImg');
        if (sigPreviewImg) sigPreviewImg.removeAttribute('src');
        const sigPreviewWrap = document.getElementById('sigUploadPreviewWrap');
        if (sigPreviewWrap) sigPreviewWrap.style.display = 'none';
        const sigDropBox = document.getElementById('sigDropBox');
        if (sigDropBox) sigDropBox.style.display = '';
        const sigBadge = document.getElementById('sigStatusBadge');
        if (sigBadge) sigBadge.className = 'status-indicator status-pending';
        const sigIcon = document.getElementById('sigStatusIcon');
        if (sigIcon) sigIcon.textContent = '⚪';
        const sigMsg = document.getElementById('sigStatusMsg');
        if (sigMsg) sigMsg.textContent = 'Signature required to execute Form RPS 01-A declaration.';

        // Reset CV dropzone UI
        cvInvalidAttempt = false;
        const cvFileInput = document.getElementById('cvFile');
        if (cvFileInput && typeof cvFileInput.setCustomValidity === 'function') cvFileInput.setCustomValidity('');
        const fileDropBox = document.getElementById('fileDropBox');
        if (fileDropBox) fileDropBox.classList.remove('has-file', 'field-invalid');
        const fileNameDisplay = document.getElementById('fileNameDisplay');
        if (fileNameDisplay) fileNameDisplay.textContent = 'Click or drag & drop your CV (PDF/DOCX)';

        checkConditionalReveals();
        recalculateAllSeaTimes();
        showStep(1);
        if (draftIndicator) draftIndicator.classList.remove('saving');
        const footerInd = document.getElementById('footerDraftIndicator');
        if (footerInd) footerInd.classList.remove('saving');
        if (draftStatusEl) draftStatusEl.textContent = 'Draft cleared';
        const footerStatus = document.getElementById('footerDraftStatus');
        if (footerStatus) footerStatus.textContent = 'Draft cleared';
        showAlert('Draft has been reset.', 'info');
      }
    });
  }

  function initFieldListeners() {
    if (!form) return;
    form.addEventListener('input', scheduleAutosave);
    form.addEventListener('change', (e) => {
      scheduleAutosave();
      checkConditionalReveals(e.target);
    });
    form.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter') return;
      const tag = e.target.tagName ? e.target.tagName.toLowerCase() : '';
      if (tag === 'textarea' || (tag === 'button' && e.target.type === 'submit')) return;
      if (tag === 'input' && currentStep < TOTAL_STEPS) {
        e.preventDefault();
        nextBtn?.click();
      }
    });

    // CV File drag and drop
    const cvFileInput = document.getElementById('cvFile');
    const fileDropBox = document.getElementById('fileDropBox');
    const fileNameDisplay = document.getElementById('fileNameDisplay');

    if (cvFileInput && fileDropBox) {
      ['dragenter', 'dragover'].forEach((eventName) => {
        fileDropBox.addEventListener(eventName, (e) => {
          e.preventDefault();
          fileDropBox.classList.add('dragover');
        });
      });

      ['dragleave', 'drop'].forEach((eventName) => {
        fileDropBox.addEventListener(eventName, (e) => {
          e.preventDefault();
          fileDropBox.classList.remove('dragover');
        });
      });

      fileDropBox.addEventListener('drop', (e) => {
        if (e.dataTransfer.files && e.dataTransfer.files.length) {
          cvFileInput.files = e.dataTransfer.files;
          updateFileNameDisplay();
        }
      });

      cvFileInput.addEventListener('change', updateFileNameDisplay);

      function updateFileNameDisplay() {
        const file = cvFileInput.files && cvFileInput.files[0];
        if (!file) {
          cvInvalidAttempt = false;
          fileNameDisplay.textContent = 'Click or drag & drop your CV (PDF/DOCX)';
          fileDropBox.classList.remove('has-file', 'field-invalid');
          cvFileInput.removeAttribute('aria-invalid');
          if (typeof cvFileInput.setCustomValidity === 'function') cvFileInput.setCustomValidity('');
          return;
        }
        const cvCheck = validateCvSelection(file);
        if (!cvCheck.ok) {
          const tooBig = file.size > 10 * 1024 * 1024;
          cvInvalidAttempt = true;
          cvFileInput.value = '';
          fileDropBox.classList.remove('has-file');
          fileDropBox.classList.add('field-invalid');
          cvFileInput.setAttribute('aria-invalid', 'true');
          if (typeof cvFileInput.setCustomValidity === 'function') {
            cvFileInput.setCustomValidity('Unsupported CV format or file exceeds 10 MB. Please upload a PDF, DOC, or DOCX file up to 10 MB.');
          }
          fileNameDisplay.textContent = tooBig
            ? `File too large (${(file.size / (1024 * 1024)).toFixed(1)} MB) — max 10 MB PDF/DOC/DOCX`
            : 'Invalid format — choose a PDF, DOC, or DOCX file';
          showAlert('Unsupported CV format or file exceeds 10 MB. Please upload a PDF, DOC, or DOCX file up to 10 MB.', 'error');
          fileDropBox.scrollIntoView({ behavior: 'smooth', block: 'center' });
          return;
        }
        cvInvalidAttempt = false;
        const sizeKb = Math.round(file.size / 1024);
        fileNameDisplay.textContent = `✓ ${file.name} (${sizeKb} KB)`;
        if (typeof cvFileInput.setCustomValidity === 'function') cvFileInput.setCustomValidity('');
        cvFileInput.removeAttribute('aria-invalid');
        fileDropBox.classList.remove('field-invalid');
        fileDropBox.classList.add('has-file');
        hideAlert();
      }
    }
  }

  /* ==========================================================================
     4. CONDITIONAL FIELDS (MEDICAL / RANK SPECIFIC)
     ========================================================================== */
  function checkConditionalReveals() {
    let anyMedDetailVisible = false;
    if (schema) Object.entries(schema.fields).forEach(([name, spec]) => {
      if (!spec.when) return;
      const input = form.querySelector(`[name="${name}"]`);
      if (!input) return;
      const active = form.querySelector(`[name="${spec.when[0]}"]:checked`)?.value.trim() === spec.when[1];
      input.required = active;
      const wrapper = input.closest('[data-condition]');
      if (wrapper) {
        wrapper.style.display = active ? 'block' : 'none';
        if (active) anyMedDetailVisible = true;
      }
    });
    const secMedDetailsTitle = document.getElementById('secMedDetailsTitle');
    if (secMedDetailsTitle) secMedDetailsTitle.style.display = anyMedDetailVisible ? 'block' : 'none';

    // Medical signoff reveal
    const medSignoffChecked = document.querySelector('input[name="medical_signoff"]:checked');
    const medDetailsBox = document.getElementById('medSignoffDetails');
    if (medDetailsBox) {
      medDetailsBox.style.display = (medSignoffChecked?.value.trim() === 'Yes') ? 'block' : 'none';
    }

    // U.S. Visa conditional required markers (Step 3)
    const usVisaVal = document.getElementById('usVisa')?.value;
    const usVisaRequired = Boolean(usVisaVal && usVisaVal !== 'None');
    ['us_visa_no', 'us_visa_poi', 'us_visa_doi', 'us_visa_doe'].forEach((name) => {
      const el = form.querySelector(`[name="${name}"]`);
      if (el) el.required = usVisaRequired;
    });
    document.querySelectorAll('.us-visa-req').forEach((el) => {
      el.style.display = usVisaRequired ? 'inline' : 'none';
    });

    // NRI Bank conditional required markers (Step 8)
    const nriAccVal = form.querySelector('[name="nri_account_no"]')?.value.trim();
    const nriRequired = Boolean(nriAccVal);
    ['nri_account_type', 'nri_holder_name', 'nri_bank_name', 'nri_ifsc_swift'].forEach((name) => {
      const el = form.querySelector(`[name="${name}"]`);
      if (el) el.required = nriRequired;
    });
    document.querySelectorAll('.nri-req').forEach((el) => {
      el.style.display = nriRequired ? 'inline' : 'none';
    });

    // Rank role highlighting
    const rankSelect = document.getElementById('posRank');
    if (rankSelect) {
      const val = rankSelect.value.toLowerCase();
      const deckBlock = document.getElementById('miscDeckBlock');
      const engBlock = document.getElementById('miscEngBlock');
      const elecBlock = document.getElementById('miscElecBlock');

      if (deckBlock && engBlock && elecBlock) {
        if (val.includes('master') || val.includes('officer') || val.includes('bosun') || val.includes('seaman') || val.includes('deck')) {
          deckBlock.style.borderLeft = '4px solid var(--brand-blue)';
        } else {
          deckBlock.style.borderLeft = 'none';
        }

        if (val.includes('engineer') || val.includes('oiler') || val.includes('motor') || val.includes('fitter') || val.includes('welder')) {
          engBlock.style.borderLeft = '4px solid var(--brand-blue)';
        } else {
          engBlock.style.borderLeft = 'none';
        }

        if (val.includes('eto') || val.includes('electrical')) {
          elecBlock.style.borderLeft = '4px solid var(--brand-blue)';
        } else {
          elecBlock.style.borderLeft = 'none';
        }
      }
    }
  }

  /* ==========================================================================
     5. DYNAMIC TABLES (SEA SERVICE, DEPENDENTS, EDUCATION)
     ========================================================================== */
  function initDynamicTables() {
    // Add Sea Service Row Button
    const addSeaBtn = document.getElementById('addSeaServiceBtn');
    if (addSeaBtn) {
      addSeaBtn.addEventListener('click', () => {
        addSeaServiceRow();
        scheduleAutosave();
      });
    }

    // Add Family Row Button
    const addFamBtn = document.getElementById('addFamilyRowBtn');
    if (addFamBtn) {
      addFamBtn.addEventListener('click', () => {
        addFamilyRow();
        scheduleAutosave();
      });
    }

    // Add Education Row Button
    const addEduBtn = document.getElementById('addEduRowBtn');
    if (addEduBtn) {
      addEduBtn.addEventListener('click', () => {
        addEduRow();
        scheduleAutosave();
      });
    }

    // Event delegation for Remove Row buttons
    document.addEventListener('click', (e) => {
      if (e.target.closest('.btn-remove-row')) {
        const row = e.target.closest('tr');
        const tbody = row?.parentElement;
        if (row && tbody) {
          if (tbody.children.length > 1) {
            row.remove();
            reindexTable(tbody);
            reindexSeaServiceRows();
            scheduleAutosave();
          } else {
            showAlert('At least one row must remain in this table.', 'info');
          }
        }
      }
    });
  }

  function addSeaServiceRow() {
    if (!seaServiceTableBody) return;
    const count = seaServiceTableBody.children.length + 1;
    if (count > 10) {
      showAlert('Maximum of 10 sea service vessels reached.', 'info');
      return;
    }

    const tr = document.createElement('tr');
    tr.className = 'sea-row';
    tr.innerHTML = `
      <td style="text-align:center;font-weight:700;">${count}</td>
      <td><input type="text" name="sea_owner_${count}" placeholder="Owner / Manager" aria-label="Owner or Manager"></td>
      <td><input type="text" name="sea_vessel_${count}" placeholder="Vessel Name" aria-label="Vessel Name"></td>
      <td><input type="text" name="sea_built_${count}" placeholder="Year" aria-label="Year Built" style="width:65px;"></td>
      <td>
        <select name="sea_type_${count}" aria-label="Vessel Type" style="min-width:110px;">
          <option value="">Type</option>
          <option value="Bulk Carrier">Bulk</option>
          <option value="Oil Tanker">Oil Tanker</option>
          <option value="Chemical Tanker">Chemical</option>
          <option value="LPG/LNG">Gas Tanker</option>
          <option value="Container">Container</option>
          <option value="General Cargo">Gen Cargo</option>
          <option value="Offshore AHTS/PSV">Offshore</option>
          <option value="Tug/Barge">Tug</option>
        </select>
      </td>
      <td><input type="text" name="sea_grt_${count}" placeholder="GRT" aria-label="Gross Tonnage" style="width:75px;"></td>
      <td><input type="text" name="sea_dwt_${count}" placeholder="DWT" aria-label="Deadweight" style="width:75px;"></td>
      <td><input type="text" name="sea_engine_${count}" placeholder="e.g. MAN B&W" aria-label="Main Engine Type" style="min-width:90px;"></td>
      <td><input type="text" name="sea_bhp_${count}" placeholder="BHP" aria-label="BHP or kW" style="width:70px;"></td>
      <td><input type="text" name="sea_rank_${count}" placeholder="Rank" aria-label="Rank Served" style="min-width:80px;"></td>
      <td><input type="date" name="sea_from_${count}" class="sea-date-from" aria-label="Sign On Date"></td>
      <td><input type="date" name="sea_to_${count}" class="sea-date-to" aria-label="Sign Off Date"></td>
      <td><input type="text" name="sea_total_${count}" class="sea-duration-calc" placeholder="e.g. 6M 0D" aria-label="Total Duration" readonly style="width:70px;background:#f8fafc;font-weight:600;"></td>
      <td><input type="text" name="sea_reason_${count}" placeholder="Sign-off reason" aria-label="Reason for Sign Off" style="min-width:110px;"></td>
      <td class="no-print" style="text-align:center;"><button type="button" class="btn-remove-row" title="Delete row" aria-label="Delete sea service row">×</button></td>
    `;
    seaServiceTableBody.appendChild(tr);
    initCalculationListeners();
  }

  function reindexSeaServiceRows() {
    if (!seaServiceTableBody) return;
    Array.from(seaServiceTableBody.children).forEach((row, idx) => {
      const numCell = row.children[0];
      if (numCell) numCell.textContent = idx + 1;
    });
  }

  function addFamilyRow() {
    if (!familyTableBody) return;
    const count = familyTableBody.children.length + 1;
    if (count > 12) return showAlert('Maximum of 12 family records reached.', 'info');
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td>
        <select name="fam_rel_${count}" aria-label="Relationship" style="min-width:100px;">
          <option value="Wife">Wife</option>
          <option value="Child (M)">Child (M)</option>
          <option value="Child (F)">Child (F)</option>
          <option value="Father">Father</option>
          <option value="Mother">Mother</option>
        </select>
      </td>
      <td><input type="text" name="fam_name_${count}" placeholder="Full Name" aria-label="Family Member Full Name"></td>
      <td><input type="date" name="fam_anniv_${count}" aria-label="Marriage Anniversary"></td>
      <td><input type="date" name="fam_dob_${count}" aria-label="Date of Birth"></td>
      <td><input type="text" name="fam_ppt_${count}" placeholder="Passport No" aria-label="Passport Number"></td>
      <td><input type="date" name="fam_doi_${count}" aria-label="Passport Date of Issue"></td>
      <td><input type="text" name="fam_poi_${count}" placeholder="Place of Issue" aria-label="Passport Place of Issue"></td>
      <td><input type="date" name="fam_doe_${count}" aria-label="Passport Date of Expiry"></td>
      <td>
        <select name="fam_ecnr_${count}" aria-label="ECNR Status" style="width:70px;">
          <option value="YES">YES</option>
          <option value="NO">NO</option>
        </select>
      </td>
      <td class="no-print" style="text-align:center;"><button type="button" class="btn-remove-row" title="Delete row" aria-label="Delete family row">×</button></td>
    `;
    familyTableBody.appendChild(tr);
  }

  function addEduRow() {
    if (!eduTableBody) return;
    const count = eduTableBody.children.length + 1;
    if (count > 12) return showAlert('Maximum of 12 education records reached.', 'info');
    const tr = document.createElement('tr');
    tr.innerHTML = `
      <td><input type="text" name="edu_school_${count}" placeholder="School / College / University" aria-label="School or College"></td>
      <td><input type="date" name="edu_from_${count}" aria-label="Education From Date" style="width:130px;"></td>
      <td><input type="date" name="edu_to_${count}" aria-label="Education To Date" style="width:130px;"></td>
      <td><input type="text" name="edu_degree_${count}" placeholder="Qualification / Degree" aria-label="Degree or Certificate"></td>
      <td class="no-print" style="text-align:center;"><button type="button" class="btn-remove-row" title="Delete row" aria-label="Delete education row">×</button></td>
    `;
    eduTableBody.appendChild(tr);
  }

  /* ==========================================================================
     6. SEA-TIME AUTOMATIC DURATION CALCULATOR
     ========================================================================== */
  function initCalculationListeners() {
    const fromInputs = document.querySelectorAll('.sea-date-from');
    const toInputs = document.querySelectorAll('.sea-date-to');

    fromInputs.forEach((input) => {
      input.removeEventListener('change', calculateSeaTimeForRow);
      input.addEventListener('change', calculateSeaTimeForRow);
    });

    toInputs.forEach((input) => {
      input.removeEventListener('change', calculateSeaTimeForRow);
      input.addEventListener('change', calculateSeaTimeForRow);
    });
  }

  function calculateSeaTimeForRow(e) {
    const row = e.target.closest('tr');
    if (!row) return;

    const fromDateVal = row.querySelector('.sea-date-from')?.value;
    const toDateVal = row.querySelector('.sea-date-to')?.value;
    const calcInput = row.querySelector('.sea-duration-calc');

    if (!calcInput) return;

    calcInput.value = fromDateVal && toDateVal ? ApplicationValidation.seaDuration(fromDateVal, toDateVal) || 'Invalid' : '';
  }

  function recalculateAllSeaTimes() {
    document.querySelectorAll('.sea-row').forEach((row) => {
      const from = row.querySelector('.sea-date-from');
      if (from) {
        calculateSeaTimeForRow({ target: from });
      }
    });
  }

  /* ==========================================================================
     7. ALERT / NOTIFICATION BANNER HELPER
     ========================================================================== */
  function showAlert(msg, type = 'error') {
    if (!appAlertBox) return;
    appAlertBox.className = `form-alert ${type}-alert`;
    appAlertBox.textContent = msg;
    appAlertBox.style.display = 'block';
    appAlertBox.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  function hideAlert() {
    if (appAlertBox) {
      appAlertBox.style.display = 'none';
    }
  }

  function addExtraRow(group) {
    const spec = schema.repeats[group];
    const body = document.getElementById(group+'TableBody');
    if (!body || body.children.length >= spec.max) return;
    const row = document.createElement('tr');
    const n = body.children.length + 1;
    spec.fields.forEach(name => {
      const cell = row.insertCell();
      const input = document.createElement('input');
      input.name = name+'_'+n;
      input.type = /_(doi|doe)$/.test(name) ? 'date' : 'text';
      input.setAttribute('type', input.type);
      if (input.type === 'text') input.maxLength = 120;
      input.setAttribute('aria-label', name.replaceAll('_', ' '));
      cell.appendChild(input);
    });
    const removeCell = row.insertCell();
    removeCell.className = 'no-print';
    removeCell.style.textAlign = 'center';
    const remove = document.createElement('button');
    remove.type = 'button'; remove.className = 'btn-remove-row'; remove.textContent = '×';
    remove.title = 'Delete row';
    remove.setAttribute('aria-label', 'Remove record');
    removeCell.appendChild(remove);
    body.appendChild(row);
  }

  function reindexTable(body) {
    Array.from(body.children).forEach((row, index) => {
      row.querySelectorAll('input, select').forEach(input => {
        input.name = input.name.replace(/_\d+$/, '_'+(index+1));
      });
    });
  }

  function collectData() {
    const data = Object.fromEntries(new FormData(form));
    for (const [group, spec] of Object.entries(schema.repeats)) {
      const id = {family:'familyTableBody', education:'eduTableBody', sea_service:'seaServiceTableBody'}[group] || group+'TableBody';
      data[spec.key] = [];
      document.querySelectorAll('#'+id+' tr').forEach(row => {
        const entry = {};
        row.querySelectorAll('input, select').forEach(input => { entry[input.name.replace(/_\d+$/, '')] = input.value.trim(); });
        if (spec.fields.some(key => !['fam_rel', 'fam_ecnr', 'sea_total'].includes(key) && entry[key])) data[spec.key].push(entry);
      });
    }
    return data;
  }

  function displayErrors(errors) {
    form.querySelectorAll('.field-invalid').forEach(input => { input.classList.remove('field-invalid'); input.removeAttribute('aria-invalid'); });
    let first;
    for (const [key] of Object.entries(errors)) {
      let input = form.querySelector(`[name="${key}"]`);
      const parts = key.split('.');
      if (!input && parts.length === 3) {
        const group = Object.entries(schema.repeats).find(([, s]) => s.key === parts[0])?.[0];
        const id = {family:'familyTableBody',education:'eduTableBody',sea_service:'seaServiceTableBody'}[group] || group+'TableBody';
        const rows = Array.from(document.querySelectorAll('#'+id+' tr')).filter(row => {
          const entry = {};
          row.querySelectorAll('input, select').forEach(el => { entry[el.name.replace(/_\d+$/, '')] = el.value.trim(); });
          return schema.repeats[group].fields.some(fieldKey => !['fam_rel', 'fam_ecnr', 'sea_total'].includes(fieldKey) && entry[fieldKey]);
        });
        input = rows[Number(parts[1])]?.querySelector(`[name^="${parts[2]}_"]`);
      }
      if (input) {
        const visualTarget = key === 'cv_file'
          ? document.getElementById('fileDropBox')
          : key === 'applicant_photo'
            ? document.getElementById('photoUploadCard')
            : key === 'signature_data'
              ? document.getElementById('signatureCard')
              : input;
        (visualTarget || input).classList.add('field-invalid');
        input.setAttribute('aria-invalid', 'true');
        if (!first) first = input;
      }
    }
    if (first) {
      showStep(Number(first.closest('[data-step]')?.dataset.step || currentStep));
      if (first.type !== 'hidden') first.focus();
    }
    showAlert(Object.values(errors)[0], 'error');
  }

  /* ==========================================================================
     8. FINAL FORM SUBMISSION PIPELINE (AJAX / FETCH)
     ========================================================================== */
  if (form) {
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (isSubmitting || isCompleted || !schema) return;
      for (let step = 1; step < TOTAL_STEPS; step++) {
        const errors = ApplicationValidation.validate(collectData(), schema, step);
        if (Object.keys(errors).length) { showStep(step); displayErrors(errors); return; }
      }

      // Check Photo Verification before final submit (fail closed when enabled)
      if (appSettings.enable_applicant_photo) {
        const photoInput = document.getElementById('applicantPhoto');
        if (photoInput && (!photoInput.files || photoInput.files.length === 0 || !photoVerified)) {
          const photoCard = document.getElementById('photoUploadCard');
          showStep(1);
          photoCard?.classList.add('field-invalid');
          photoCard?.scrollIntoView({ behavior: 'smooth', block: 'center' });
          showAlert('⚠️ Please upload an applicant passport photograph with a clearly visible human face before submitting.', 'error');
          return;
        }
      }

      if (!validateStep(TOTAL_STEPS)) {
        if (currentStep !== TOTAL_STEPS) showStep(TOTAL_STEPS);
        return;
      }

      // Disable Submit Button & Show Spinner
      isSubmitting = true;
      if (submitBtn) {
        submitBtn.disabled = true;
        submitBtn.innerHTML = `<span>⏳ Transmitting Application Dossier...</span>`;
      }
      hideAlert();

      try {
        const formData = new FormData(form);
        formData.set('application_type', 'full_rps_01_a');

        // Submit the same complete repeat records used by validation.
        const allData = collectData();
        for (const spec of Object.values(schema.repeats)) formData.set(spec.key, JSON.stringify(allData[spec.key]));

        // Submit via Fetch
        const response = await fetch('/submit_application.php', {
          method: 'POST',
          body: formData,
          headers: {
            Accept: 'application/json',
            'Idempotency-Key': submissionKey
          }
        });

        const result = await response.json().catch(() => null);

        if (response.ok && result && result.success) {
          if (!/^SS-APP-\d{4}-[A-F0-9]{12}$/.test(result.refNumber || '') || !/^\/download_application\.php\?token=[a-f0-9]{64}$/.test(result.downloadUrl || '')) throw new Error('Incomplete server acknowledgement');
          // Transmission Succeeded!
          clearTimeout(autosaveTimer);
          try { sessionStorage.removeItem(STORAGE_KEY); sessionStorage.removeItem(KEY_STORAGE); } catch { /* Completion does not depend on browser storage. */ }
          renderSuccessView(result.refNumber, result.downloadUrl);
        } else {
          // Server returned an error message
          const err = result?.error || 'A server communication error occurred during transmission.';
          if (result?.errors) displayErrors(result.errors);
          else showAlert('Submission error: '+err, 'error');
          if (submitBtn) {
            submitBtn.disabled = false;
            submitBtn.innerHTML = `<span>Submit Official Application (Form RPS 01-A)</span>`;
          }
        }
      } catch (networkError) {
        console.error('[RPS 01-A] Network Error:', networkError);
        showAlert('Unable to confirm submission. Your form is retained. Retry with the same data and CV; this will not create a duplicate.', 'error');
        if (submitBtn) {
          submitBtn.disabled = false;
          submitBtn.innerHTML = `<span>Submit Official Application (Form RPS 01-A)</span>`;
        }
      } finally { isSubmitting = false; }
    });
  }

  /* ==========================================================================
     9. PASSPORT PHOTO UPLOAD & CLIENT FACE DETECTION
     ========================================================================== */
  async function hasValidImageMagicBytes(file) {
    try {
      const buf = await file.slice(0, 12).arrayBuffer();
      const bytes = new Uint8Array(buf);
      if (bytes.length < 12) return false;
      const isJpeg = bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF;
      const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47 && bytes[4] === 0x0D && bytes[5] === 0x0A && bytes[6] === 0x1A && bytes[7] === 0x0A;
      const isWebp = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50;
      return isJpeg || isPng || isWebp;
    } catch {
      return false;
    }
  }

  function initPhotoVerification() {
    const photoInput = document.getElementById('applicantPhoto');
    const photoPreviewFrame = document.getElementById('photoPreviewFrame');
    const photoPreviewImg = document.getElementById('photoPreviewImg');
    const photoPlaceholder = document.getElementById('photoPlaceholder');
    const photoScanOverlay = document.getElementById('photoScanOverlay');
    const photoStatusBadge = document.getElementById('photoStatusBadge');
    const photoStatusMsg = document.getElementById('photoStatusMsg');
    const photoStatusIcon = document.getElementById('photoStatusIcon');
    const photoFileMeta = document.getElementById('photoFileMeta');
    const photoBtnLabel = document.getElementById('photoBtnLabel');
    const removePhotoBtn = document.getElementById('removePhotoBtn');
    const photoUploadCard = document.getElementById('photoUploadCard');

    if (!photoInput) return;
    let photoSelectionSeq = 0;

    function resetPhotoPreview() {
      if (photoPreviewImg) { photoPreviewImg.removeAttribute('src'); photoPreviewImg.style.display = 'none'; }
      if (photoPlaceholder) photoPlaceholder.style.display = 'flex';
      if (photoScanOverlay) photoScanOverlay.style.display = 'none';
      if (photoFileMeta) photoFileMeta.style.display = 'none';
      if (removePhotoBtn) removePhotoBtn.style.display = 'none';
      if (photoBtnLabel) photoBtnLabel.textContent = 'Choose Passport Photo';
    }

    function setPhotoStatus(type, msg, icon) {
      if (!photoStatusBadge || !photoStatusMsg) return;
      photoStatusBadge.className = 'status-indicator status-' + type;
      photoStatusMsg.textContent = msg;
      if (photoStatusIcon && icon) photoStatusIcon.textContent = icon;
      if (type === 'success') {
        photoUploadCard?.classList.remove('field-invalid');
        photoPreviewFrame?.classList.add('has-photo');
        photoPreviewFrame?.classList.remove('has-error');
      } else if (type === 'error') {
        photoUploadCard?.classList.add('field-invalid');
        photoPreviewFrame?.classList.remove('has-photo');
        photoPreviewFrame?.classList.add('has-error');
      } else {
        photoUploadCard?.classList.remove('field-invalid');
        photoPreviewFrame?.classList.remove('has-photo', 'has-error');
      }
    }

    async function handleSelectedPhotoFile(file) {
      const seq = ++photoSelectionSeq;
      if (!file) {
        photoVerified = false;
        resetPhotoPreview();
        setPhotoStatus('pending', 'No photo selected. Upload is required to advance to Step 2.', '⚪');
        return;
      }

      // Check file size (max 5MB)
      const maxSizeBytes = 5 * 1024 * 1024;
      if (file.size > maxSizeBytes) {
        photoVerified = false;
        photoInput.value = '';
        resetPhotoPreview();
        setPhotoStatus('error', 'File size exceeds 5MB limit (' + (file.size / (1024 * 1024)).toFixed(1) + 'MB). Please choose a smaller image.', '⚠️');
        return;
      }

      // Check MIME type and magic bytes to prevent spoofed non-image files
      const validTypes = ['image/jpeg', 'image/png', 'image/webp'];
      if (!validTypes.includes(file.type.toLowerCase()) || !(await hasValidImageMagicBytes(file))) {
        if (seq !== photoSelectionSeq) return;
        photoVerified = false;
        photoInput.value = '';
        resetPhotoPreview();
        setPhotoStatus('error', 'Invalid image file. Only authentic JPG, PNG, and WebP images are accepted.', '⚠️');
        return;
      }
      if (seq !== photoSelectionSeq) return;

      // Display file metadata
      if (photoFileMeta) {
        photoFileMeta.textContent = `${file.name} (${Math.round(file.size / 1024)} KB)`;
        photoFileMeta.style.display = 'block';
      }

      // Read as Data URL & Load Image
      const reader = new FileReader();
      reader.onerror = () => {
        if (seq !== photoSelectionSeq) return;
        photoVerified = false;
        photoInput.value = '';
        resetPhotoPreview();
        setPhotoStatus('error', 'Could not read the selected image file. Please try another photo.', '⚠️');
      };
      reader.onload = (e) => {
        if (seq !== photoSelectionSeq) return;
        const dataUrl = e.target.result;
        const img = new Image();
        img.onerror = () => {
          if (seq !== photoSelectionSeq) return;
          photoVerified = false;
          photoInput.value = '';
          resetPhotoPreview();
          setPhotoStatus('error', 'Corrupted or unreadable image file. Please upload a valid JPG, PNG, or WebP photo.', '⚠️');
        };
        img.onload = async () => {
          if (seq !== photoSelectionSeq) return;
          if (img.naturalWidth < 160 || img.naturalHeight < 160) {
            photoVerified = false;
            photoInput.value = '';
            resetPhotoPreview();
            setPhotoStatus('error', `Resolution too low (${img.naturalWidth}x${img.naturalHeight}px). Minimum 160x160px required for passport photo.`, '⚠️');
            return;
          }
          if (img.naturalWidth > 4096 || img.naturalHeight > 4096) {
            photoVerified = false;
            photoInput.value = '';
            resetPhotoPreview();
            setPhotoStatus('error', `Resolution too large (${img.naturalWidth}x${img.naturalHeight}px). Maximum 4096x4096px allowed.`, '⚠️');
            return;
          }

          if (photoPreviewImg) {
            photoPreviewImg.src = dataUrl;
            photoPreviewImg.style.display = 'block';
          }
          if (photoPlaceholder) photoPlaceholder.style.display = 'none';
          if (photoScanOverlay) photoScanOverlay.style.display = 'flex';
          setPhotoStatus('scanning', 'Analyzing passport photo against RPS 01-A compliance standards...', '🔍');

          try {
            if (typeof window === 'undefined' || !window.FaceDetectorEngine) {
              photoVerified = false;
              photoInput.value = '';
              if (photoScanOverlay) photoScanOverlay.style.display = 'none';
              setPhotoStatus('error', 'Face verification module failed to load. Please refresh the page and retry.', '❌');
              return;
            }

            const check = await window.FaceDetectorEngine.verifyPassportPhoto(img);
            if (seq !== photoSelectionSeq) return;

            if (photoScanOverlay) photoScanOverlay.style.display = 'none';

            if (check.verified) {
              photoVerified = true;
              const msg = `✓ Passport Photo Verified: Human face clearly detected and properly framed (Confidence: ${check.confidence}%)`;
              setPhotoStatus('success', msg, '✅');
              if (removePhotoBtn) removePhotoBtn.style.display = 'inline-flex';
              if (photoBtnLabel) photoBtnLabel.textContent = 'Change Photo';
              scheduleAutosave();
            } else {
              photoVerified = false;
              photoInput.value = ''; // Immediately clear invalid photo from form submission
              setPhotoStatus('error', `⚠️ Rejected: ${check.error}`, '❌');
              if (removePhotoBtn) removePhotoBtn.style.display = 'inline-flex';
              if (photoBtnLabel) photoBtnLabel.textContent = 'Choose Different Photo';
            }
          } catch (detErr) {
            if (seq !== photoSelectionSeq) return;
            console.error('[Face Detection Error]', detErr);
            if (photoScanOverlay) photoScanOverlay.style.display = 'none';
            photoVerified = false;
            photoInput.value = '';
            setPhotoStatus('error', '⚠️ Unable to verify passport photo. Please try a clearer JPG or PNG photograph.', '❌');
            if (removePhotoBtn) removePhotoBtn.style.display = 'inline-flex';
            if (photoBtnLabel) photoBtnLabel.textContent = 'Choose Different Photo';
          }
        };
        img.src = dataUrl;
      };
      reader.readAsDataURL(file);
    }

    photoInput.addEventListener('change', () => {
      handleSelectedPhotoFile(photoInput.files && photoInput.files[0]);
    });

    if (photoUploadCard) {
      ['dragenter', 'dragover'].forEach((ev) => {
        photoUploadCard.addEventListener(ev, (e) => {
          e.preventDefault();
          photoUploadCard.classList.add('dragover');
        });
      });
      ['dragleave', 'drop'].forEach((ev) => {
        photoUploadCard.addEventListener(ev, (e) => {
          e.preventDefault();
          photoUploadCard.classList.remove('dragover');
        });
      });
      photoUploadCard.addEventListener('drop', (e) => {
        if (e.dataTransfer?.files?.length) {
          photoInput.files = e.dataTransfer.files;
          handleSelectedPhotoFile(photoInput.files[0]);
        }
      });
    }

    if (removePhotoBtn) {
      removePhotoBtn.addEventListener('click', () => {
        photoSelectionSeq++;
        photoInput.value = '';
        photoVerified = false;
        resetPhotoPreview();
        setPhotoStatus('pending', 'No photo selected. Upload is required to advance to Step 2.', '⚪');
        scheduleAutosave();
      });
    }
  }

  /* ==========================================================================
     10. APPLICANT SIGNATURE COMPONENT (DRAW & UPLOAD MODES)
     ========================================================================== */
  function initSignatureComponent() {
    const canvas = document.getElementById('signatureCanvas');
    const sigDataInput = document.getElementById('signatureData');
    const sigFileInput = document.getElementById('signatureFile');
    const tabDraw = document.getElementById('tabDrawSig');
    const tabUpload = document.getElementById('tabUploadSig');
    const drawPanel = document.getElementById('sigDrawPanel');
    const uploadPanel = document.getElementById('sigUploadPanel');
    const sigModeHint = document.getElementById('sigModeHint');
    const clearBtn = document.getElementById('clearSignatureBtn');
    const undoBtn = document.getElementById('undoSignatureBtn');
    const sigStatusBadge = document.getElementById('sigStatusBadge');
    const sigStatusMsg = document.getElementById('sigStatusMsg');
    const sigStatusIcon = document.getElementById('sigStatusIcon');
    const sigCard = document.getElementById('signatureCard');
    const uploadPreviewWrap = document.getElementById('sigUploadPreviewWrap');
    const uploadPreviewImg = document.getElementById('sigUploadPreviewImg');
    const removeSigUploadBtn = document.getElementById('removeSigUploadBtn');
    const sigDropBox = document.getElementById('sigDropBox');

    if (!canvas) return;

    function setSigStatus(type, msg, icon) {
      if (!sigStatusBadge || !sigStatusMsg) return;
      sigStatusBadge.className = 'status-indicator status-' + type;
      sigStatusMsg.textContent = msg;
      if (sigStatusIcon && icon) sigStatusIcon.textContent = icon;
      if (type === 'success') {
        sigCard?.classList.remove('field-invalid');
      } else if (type === 'error') {
        sigCard?.classList.add('field-invalid');
      } else {
        sigCard?.classList.remove('field-invalid');
      }
    }

    if (typeof window !== 'undefined' && window.SignaturePad) {
      currentSigPad = new window.SignaturePad(canvas, {
        strokeColor: '#071b34',
        strokeWidth: 2.5,
        onStrokeEnd: (validation) => {
          if (validation.valid) {
            signatureVerified = true;
            if (sigDataInput) sigDataInput.value = validation.dataUrl || currentSigPad.toDataURL('image/png');
            setSigStatus('success', `✓ Signature Verified (${validation.strokeCount} strokes, good density)`, '✅');
          } else {
            signatureVerified = false;
            if (sigDataInput) sigDataInput.value = '';
            setSigStatus('error', `⚠️ ${validation.error}`, '❌');
          }
        }
      });
    }

    if (tabDraw && tabUpload) {
      tabDraw.addEventListener('click', () => {
        tabDraw.classList.add('active');
        tabDraw.setAttribute('aria-selected', 'true');
        tabUpload.classList.remove('active');
        tabUpload.setAttribute('aria-selected', 'false');
        if (drawPanel) drawPanel.style.display = 'block';
        if (uploadPanel) uploadPanel.style.display = 'none';
        if (sigModeHint) sigModeHint.textContent = 'Draw your official signature smoothly inside the canvas box below.';
        if (currentSigPad) {
          if (typeof currentSigPad.resize === 'function') currentSigPad.resize();
          const v = currentSigPad.validate();
          if (v.valid) {
            signatureVerified = true;
            if (sigDataInput) sigDataInput.value = v.dataUrl || currentSigPad.toDataURL('image/png');
            setSigStatus('success', `✓ Signature Verified (${v.strokeCount} strokes, good density)`, '✅');
          } else {
            signatureVerified = false;
            if (sigDataInput) sigDataInput.value = '';
            setSigStatus('pending', 'Signature required to execute Form RPS 01-A declaration.', '⚪');
          }
        }
      });

      tabUpload.addEventListener('click', () => {
        tabUpload.classList.add('active');
        tabUpload.setAttribute('aria-selected', 'true');
        tabDraw.classList.remove('active');
        tabDraw.setAttribute('aria-selected', 'false');
        if (drawPanel) drawPanel.style.display = 'none';
        if (uploadPanel) uploadPanel.style.display = 'block';
        if (sigModeHint) sigModeHint.textContent = 'Upload a clean scanned signature on white paper (PNG, JPG, WebP).';
        const previewSrc = uploadPreviewImg?.getAttribute('src');
        if (sigFileInput?.files?.[0] && previewSrc) {
          signatureVerified = true;
          if (sigDataInput) sigDataInput.value = previewSrc;
          setSigStatus('success', '✓ Signature Image Verified and attached', '✅');
        } else {
          signatureVerified = false;
          if (sigDataInput) sigDataInput.value = '';
          setSigStatus('pending', 'Upload a clean scan of your signature on white paper.', '⚪');
        }
      });
    }

    if (clearBtn) {
      clearBtn.addEventListener('click', () => {
        if (currentSigPad) currentSigPad.clear(true);
        signatureVerified = false;
        if (sigDataInput) sigDataInput.value = '';
        setSigStatus('pending', 'Canvas cleared. Signature is required to sign Form RPS 01-A.', '⚪');
      });
    }

    if (undoBtn) {
      undoBtn.addEventListener('click', () => {
        if (currentSigPad && typeof currentSigPad.undo === 'function') {
          currentSigPad.undo();
          const v = currentSigPad.validate();
          if (v.valid) {
            signatureVerified = true;
            if (sigDataInput) sigDataInput.value = v.dataUrl || currentSigPad.toDataURL('image/png');
            setSigStatus('success', `✓ Signature Verified (${v.strokeCount} strokes)`, '✅');
          } else if (currentSigPad.strokes.length === 0) {
            signatureVerified = false;
            if (sigDataInput) sigDataInput.value = '';
            setSigStatus('pending', 'Signature required to execute Form RPS 01-A declaration.', '⚪');
          } else {
            signatureVerified = false;
            if (sigDataInput) sigDataInput.value = '';
            setSigStatus('error', `⚠️ ${v.error}`, '❌');
          }
        }
      });
    }

    async function processSignatureFile(file) {
      if (!file) return;

      if (file.size > 2 * 1024 * 1024) {
        sigFileInput.value = '';
        signatureVerified = false;
        if (sigDataInput) sigDataInput.value = '';
        setSigStatus('error', 'Signature file exceeds 2MB limit. Please upload a smaller image.', '⚠️');
        return;
      }

      if (typeof window !== 'undefined' && window.SignaturePad) {
        const res = await window.SignaturePad.validateImageFile(file);
        if (res.valid) {
          signatureVerified = true;
          if (sigDataInput) sigDataInput.value = res.dataUrl;
          setSigStatus('success', `✓ Signature Image Verified (${res.inkPercent ?? '-'}% ink density, ${res.width}x${res.height}px)`, '✅');
          if (uploadPreviewImg) uploadPreviewImg.src = res.dataUrl;
          if (uploadPreviewWrap) uploadPreviewWrap.style.display = 'flex';
          if (sigDropBox) sigDropBox.style.display = 'none';
        } else {
          sigFileInput.value = '';
          signatureVerified = false;
          if (sigDataInput) sigDataInput.value = '';
          setSigStatus('error', `⚠️ ${res.error}`, '❌');
        }
      }
    }

    if (sigFileInput) {
      sigFileInput.addEventListener('change', () => {
        processSignatureFile(sigFileInput.files && sigFileInput.files[0]);
      });
    }

    if (sigDropBox && sigFileInput) {
      ['dragenter', 'dragover'].forEach((eventName) => {
        sigDropBox.addEventListener(eventName, (e) => {
          e.preventDefault();
          sigDropBox.classList.add('dragover');
        });
      });
      ['dragleave', 'drop'].forEach((eventName) => {
        sigDropBox.addEventListener(eventName, (e) => {
          e.preventDefault();
          sigDropBox.classList.remove('dragover');
        });
      });
      sigDropBox.addEventListener('drop', (e) => {
        if (e.dataTransfer?.files?.length) {
          sigFileInput.files = e.dataTransfer.files;
          processSignatureFile(sigFileInput.files[0]);
        }
      });
    }

    if (removeSigUploadBtn) {
      removeSigUploadBtn.addEventListener('click', () => {
        if (sigFileInput) sigFileInput.value = '';
        signatureVerified = false;
        if (sigDataInput) sigDataInput.value = '';
        if (uploadPreviewImg) uploadPreviewImg.removeAttribute('src');
        if (uploadPreviewWrap) uploadPreviewWrap.style.display = 'none';
        if (sigDropBox) sigDropBox.style.display = '';
        setSigStatus('pending', 'Upload a clean scan of your signature on white paper.', '⚪');
      });
    }
  }

  function renderSuccessView(refNumber, downloadUrl) {
    const card = document.querySelector('.apply-card');
    if (!card || isCompleted) return;
    isCompleted = true;
    clearTimeout(autosaveTimer);

    // Preserve the submitted values for printing while preventing further edits.
    const printCopy = document.createElement('fieldset');
    printCopy.className = 'application-print-copy';
    printCopy.disabled = true;
    card.before(printCopy);
    printCopy.appendChild(card);
    const reference = document.createElement('p');
    reference.className = 'submission-print-reference';
    reference.textContent = 'Submitted application: '+refNumber;
    card.prepend(reference);
    card.querySelectorAll('input[type="file"]').forEach(input => { input.value = ''; });

    const successCard = document.createElement('div');
    successCard.className = 'apply-card application-success-view';
    printCopy.after(successCard);

    successCard.innerHTML = `
      <div class="submission-success-card">
        <div class="success-icon-badge">✓</div>
        <h2>Application Successfully Enrolled</h2>
        <p style="color:var(--fog);font-size:14px;max-width:620px;margin:0 auto 16px auto;">
          Your official seafarer bio-data (Form RPS 01-A) has been securely validated, stored in our maritime recruitment database, and mapped to the official <b>Form RPS 01-A</b> format.
        </p>

        <div class="submission-ref-box">
          Official Reference No: <span class="submission-ref-val"></span>
        </div>

        <div style="background:#f8fafc;border:1px solid #e2e8f0;padding:20px;border-radius:4px;max-width:640px;margin:0 auto 28px auto;text-align:left;font-size:13px;line-height:1.7;">
          <b style="color:#0f172a;">Application Status &amp; Next Steps:</b>
          <ul style="margin:8px 0 0 18px;list-style:disc;color:#334155;">
            <li>Your completed application document has been automatically generated and connected to your record in private storage.</li>
            <li>Our crewing staff will review your application.</li>
            <li>Your private Word download link expires in one hour. Keep your application number for future enquiries.</li>
          </ul>
        </div>

        <div class="submission-actions-row" style="display:flex;align-items:center;justify-content:center;gap:14px;flex-wrap:wrap;">
          <a class="btn-print-bio submission-download-link" style="display:none;text-decoration:none;background:var(--brand-royal,#183358);color:#fff;align-items:center;gap:8px;padding:12px 24px;border-radius:4px;font-weight:700;box-shadow:0 4px 12px rgba(24,51,88,0.25);" download>
            <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
            Download Completed Form RPS 01-A (.docx)
          </a>
          <button type="button" class="btn-print-bio submission-print-btn" style="background:#f1f5f9;color:#1e293b;border:1px solid #cbd5e1;">
            🖨️ Print Completed Bio-Data
          </button>
          <a href="/index.html" class="btn-prev" style="text-decoration:none;">
            ← Return to Fleet Homepage
          </a>
        </div>
      </div>
    `;

    const refEl = successCard.querySelector('.submission-ref-val');
    if (refEl) refEl.textContent = refNumber;

    const dlEl = successCard.querySelector('.submission-download-link');
    if (dlEl && downloadUrl) {
      dlEl.setAttribute('href', downloadUrl);
      dlEl.style.display = 'inline-flex';
    }

    const printSuccessBtn = successCard.querySelector('.submission-print-btn');
    if (printSuccessBtn) {
      printSuccessBtn.addEventListener('click', () => window.print());
    }

    // Hide draft bar, wizard nav & mobile stepper
    const draftBar = document.querySelector('.draft-bar');
    const navWrap = document.querySelector('.wizard-nav-wrap');
    const mobStepper = document.querySelector('.mobile-stepper');
    if (draftBar) draftBar.style.display = 'none';
    if (navWrap) navWrap.style.display = 'none';
    if (mobStepper) mobStepper.style.display = 'none';

    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

})();
