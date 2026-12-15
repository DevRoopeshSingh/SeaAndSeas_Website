'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {spawnSync} = require('node:child_process');
const {DOMParser} = require('@xmldom/xmldom');
const Validation = require('../js/application-validation');
const schema = require('../js/application-schema.json');
const root = path.resolve(__dirname, '..');
let passes = 0;
function check(name, run) { run(); passes++; console.log('PASS '+name); }

// A DOM fixture uses the real HTML and application controller. Only browser
// adapters (selectors, controls, storage and events) are supplied by this test.
function browser() {
  const document = new DOMParser({onError:()=>{}}).parseFromString(fs.readFileSync(path.join(root, 'apply.html'), 'utf8'), 'text/html');
  const nativeCreate = document.createElement.bind(document);
  const events = new WeakMap();
  function descendants(node) {
    return Array.from(node.childNodes || []).flatMap(child => child.nodeType === 1 ? [child, ...descendants(child)] : []);
  }
  function matches(node, selector) {
    if (node.nodeType !== 1) return false;
    const name = /^([\w-]+)/.exec(selector)?.[1];
    if (name && node.tagName.toLowerCase() !== name) return false;
    for (const [,id] of selector.matchAll(/#([\w-]+)/g)) if (node.getAttribute('id') !== id) return false;
    for (const [,cls] of selector.matchAll(/\.([\w-]+)/g)) if (!node.className.split(/\s+/).includes(cls)) return false;
    for (const [,attr,op,value] of selector.matchAll(/\[([\w-]+)(?:(\^?=)"([^"]*)")?\]/g)) {
      if (!node.hasAttribute(attr)) return false;
      if (op === '=' && node.getAttribute(attr) !== value) return false;
      if (op === '^=' && !node.getAttribute(attr).startsWith(value)) return false;
    }
    return !selector.includes(':checked') || node.checked;
  }
  function query(node, selector) {
    const output = [];
    for (const alternative of selector.split(',')) {
      const parts = alternative.trim().split(/\s+(?=[^\]]*(?:\[|$))/);
      let parents = [node];
      for (const part of parts) parents = parents.flatMap(parent => descendants(parent).filter(child => matches(child, part)));
      for (const match of parents) if (!output.includes(match)) output.push(match);
    }
    return output;
  }
  function decorate(node) {
    if (node._browserFixture) return node;
    node._browserFixture = true;
    node.style = Object.fromEntries((node.getAttribute?.('style') || '').split(';').filter(Boolean).map(rule => { const at=rule.indexOf(':'); return [rule.slice(0,at).trim(),rule.slice(at+1).trim()]; }));
    node.addEventListener = (type, listener) => { const handlers = events.get(node) || {}; (handlers[type] ||= []).push(listener); events.set(node, handlers); };
    node.removeEventListener = () => {};
    node.querySelectorAll = selector => query(node, selector);
    node.querySelector = selector => query(node, selector)[0] || null;
    node.closest = selector => { for (let at=node; at?.nodeType===1; at=at.parentNode) if(selector.split(',').some(part=>matches(at,part.trim())))return at;return null; };
    node.scrollIntoView = () => {};
    node.focus = () => { document.focused = node; };
    node.classList = {
      add: (...classes) => { node.className = [...new Set([...node.className.split(/\s+/).filter(Boolean),...classes])].join(' '); },
      remove: (...classes) => { node.className = node.className.split(/\s+/).filter(value=>!classes.includes(value)).join(' '); }
    };
    Object.defineProperties(node, {
      children: {get:()=>Array.from(node.childNodes).filter(child=>child.nodeType===1)},
      parentElement: {get:()=>node.parentNode?.nodeType===1?node.parentNode:null},
      className: {get:()=>node.getAttribute('class') || '',set:value=>node.setAttribute('class',value)},
      name: {get:()=>node.getAttribute('name') || '',set:value=>node.setAttribute('name',value)},
      type: {get:()=>node.getAttribute('type') || 'text',set:value=>node.setAttribute('type',value)},
      required: {get:()=>node.hasAttribute('required'),set:value=>value?node.setAttribute('required',''):node.removeAttribute('required')},
      disabled: {get:()=>node.hasAttribute('disabled'),set:value=>value?node.setAttribute('disabled',''):node.removeAttribute('disabled')},
      dataset: {get:()=>new Proxy({}, {get:(_,key)=>node.getAttribute('data-'+key.replace(/[A-Z]/g,letter=>'-'+letter.toLowerCase()))})},
      innerHTML: {set:html=>{
        while(node.firstChild)node.removeChild(node.firstChild);
        const fragment = new DOMParser({onError:()=>{}}).parseFromString('<div>'+html+'</div>','text/html').documentElement;
        for(const child of Array.from(fragment.childNodes)){const copy=document.importNode(child,true);node.appendChild(copy);if(copy.nodeType===1){decorate(copy);descendants(copy).forEach(decorate);}}
      }}
    });
    let value = node.getAttribute('value') || ((node.tagName?.toLowerCase()==='input' && node.getAttribute('type')==='checkbox') ? 'on' : '');
    const selected = () => Array.from(node.getElementsByTagName('option')).find(option=>option.hasAttribute('selected')) || node.getElementsByTagName('option')[0];
    if (node.tagName?.toLowerCase()==='select') value = selected()?.getAttribute('value') || '';
    Object.defineProperty(node,'value',{get:()=>value,set:next=>{
      next=String(next);
      value=node.tagName?.toLowerCase()==='select'&&!Array.from(node.getElementsByTagName('option')).some(option=>option.getAttribute('value')===next)?'':next;
    }});
    node.checked = node.hasAttribute?.('checked') || false;
    node.files = [];
    node.setCustomValidity = () => {};
    node.checkValidity = () => !node.required || (node.type==='checkbox'?node.checked:!!node.value.trim());
    node.before = other => node.parentNode.insertBefore(other,node);
    node.after = other => node.parentNode.insertBefore(other,node.nextSibling);
    node.prepend = other => node.insertBefore(other,node.firstChild);
    node.append = (...others) => others.forEach(other=>node.appendChild(other));
    node.remove = () => node.parentNode?.removeChild(node);
    node.insertCell = () => {const cell=document.createElement('td');node.appendChild(cell);return cell;};
    if (node.tagName?.toLowerCase() === 'form') {
      node.reset = () => {
        for (const control of descendants(node).filter(el => ['input', 'select', 'textarea'].includes(el.tagName?.toLowerCase()))) {
          if (control.type === 'hidden') continue;
          if (control.type === 'checkbox' || control.type === 'radio') {
            control.checked = control.hasAttribute('checked');
          } else if (control.tagName.toLowerCase() === 'select') {
            const defOpt = Array.from(control.getElementsByTagName('option')).find(opt => opt.hasAttribute('selected')) || control.getElementsByTagName('option')[0];
            control.value = defOpt ? (defOpt.getAttribute('value') || '') : '';
          } else {
            control.value = control.getAttribute('value') || '';
          }
        }
      };
    }
    return node;
  }
  document.createElement = tag => decorate(nativeCreate(tag));
  document.addEventListener = (type,listener) => {const handlers=events.get(document)||{};(handlers[type]||=[]).push(listener);events.set(document,handlers);};
  document.querySelector = selector => query(document,selector)[0] || null;
  document.querySelectorAll = selector => query(document,selector);
  descendants(document).forEach(decorate);
  const stored = new Map();
  let saves = 0;
  const sessionStorage = {getItem:key=>stored.get(key)||null,setItem:(key,value)=>{stored.set(key,value);saves++;},removeItem:key=>stored.delete(key)};
  let timers = 0;
  const clearedTimers = [];
  class FormData {
    constructor(form) {
      this.entries = form.querySelectorAll('input, select, textarea').filter(input=>input.name&&!input.disabled&&!input.closest('fieldset[disabled]')&&(!['checkbox','radio'].includes(input.type)||input.checked)).map(input=>[input.name,input.value]);
    }
    [Symbol.iterator]() {return this.entries[Symbol.iterator]();}
  }
  const window = {scrollTo:()=>{},print:()=>{}};
  const context = vm.createContext({document,window,ApplicationValidation:Validation,sessionStorage,localStorage:{removeItem:()=>{}},crypto:{randomUUID:()=> 'test-submission-key-12345678901234567890'},FormData,Date,console,confirm:()=>true,setTimeout:()=>++timers,clearTimeout:id=>{if(id)clearedTimers.push(id);}});
  const source = fs.readFileSync(path.join(root,'js/apply.js'),'utf8').replace(/\n\}\)\(\);\s*$/, '\nwindow.testApplication = {restoreDraft, collectData, validateStep, navigateToStep, showStep, checkConditionalReveals, initStepNavigation, initFieldListeners, addFamilyRow, reindexTable, calculateSeaTimeForRow, renderSuccessView, scheduleAutosave, saveDraft, getCurrentStep: () => currentStep, setSchema: value => {schema=value;}, setAppSettings: value => {appSettings={...appSettings,...value};}};\n})();');
  vm.runInContext(source,context,{filename:'js/apply.js'});
  window.testApplication.setSchema(schema);
  return {document,app:window.testApplication,stored,sessionStorage,events,clearedTimers,get saves(){return saves;},get timers(){return timers;}};
}

check('Conditional medical details use normalized Yes answers',()=>{
  const errors=Validation.validate({medical_signoff:' Yes ',medical_unfit_disease:' Yes ',med_description:'   '},schema,2);
  for(const key of['med_vessel_name','med_occurrence_date','med_description','medical_unfit_disease_details'])assert.ok(errors[key],key);
  const dateErrors=Validation.validate({passport_doi:' 2030-01-01 ',passport_doe:' 2029-01-01 '},schema,3);
  assert.match(dateErrors.passport_doe,/after/);
});

check('Sea durations match PHP month-end and leap-year calendar differences',()=>{
  const pairs=[['2025-01-31','2025-03-01'],['2024-01-31','2024-03-01'],['2024-02-29','2025-02-28'],['2024-02-29','2025-03-01'],['2025-01-31','2025-02-28'],['2025-05-31','2025-07-01'],['2024-12-31','2025-03-01'],['2025-01-01','2025-01-01']];
  for(let i=0;i<96;i++){const start=new Date(Date.UTC(2018+i%8,i%12,28+i%4));const end=new Date(start.getTime()+(37+i*11)*86400000);pairs.push([start.toISOString().slice(0,10),end.toISOString().slice(0,10)]);}
  const php=spawnSync('php',['-r','$pairs=json_decode(stream_get_contents(STDIN),true);echo json_encode(array_map(function($p){$d=(new DateTimeImmutable($p[0]))->diff(new DateTimeImmutable($p[1]));return ($d->y*12+$d->m)."M ".$d->d."D";},$pairs));'],{input:JSON.stringify(pairs),encoding:'utf8'});
  assert.equal(php.status,0,php.stderr);
  const expected=JSON.parse(php.stdout);
  pairs.forEach(([from,to],index)=>assert.equal(Validation.seaDuration(from,to),expected[index],from+' → '+to));
  assert.equal(Validation.seaDuration('2025-03-01','2025-01-31'),'');
  assert.equal(Validation.seaDuration('2025-02-30','2025-03-01'),'');
});

check('The live sea-time calculator uses calendar durations',()=>{
  const page=browser();const from=page.document.querySelector('[name="sea_from_1"]');
  from.value='2025-01-31';page.document.querySelector('[name="sea_to_1"]').value='2025-03-01';
  page.app.calculateSeaTimeForRow({target:from});
  assert.equal(page.document.querySelector('[name="sea_total_1"]').value,'0M 29D');
});

check('Father and Mother relationships survive row removal, autosave and reload',()=>{
  for(const relation of['Father','Mother']){
    const page=browser();const body=page.document.getElementById('familyTableBody');page.app.addFamilyRow();
    const original=body.children[0];const parent=body.children[1];
    parent.querySelector('[name="fam_rel_2"]').value=relation;parent.querySelector('[name="fam_name_2"]').value='Test Parent';
    original.remove();page.app.reindexTable(body);page.app.saveDraft();
    const refreshed=browser();refreshed.stored.set('seaandseas_rps01a_draft',page.stored.get('seaandseas_rps01a_draft'));refreshed.app.restoreDraft();
    assert.equal(refreshed.document.querySelector('[name="fam_rel_1"]').value,relation);
    assert.equal(refreshed.app.collectData().family_json[0].fam_rel,relation);
  }
});

check('Blank sea history passes navigation, while populated incomplete records fail',()=>{
  const page=browser();assert.equal(page.app.validateStep(6),true);
  page.document.querySelector('[name="sea_vessel_1"]').value='Test Vessel';
  assert.equal(page.app.validateStep(6),false);
  for(const[key,value]of Object.entries({sea_owner_1:'Test Owner',sea_rank_1:'Deck Cadet',sea_from_1:'2025-01-31',sea_to_1:'2025-03-01'}))page.document.querySelector('[name="'+key+'"]').value=value;
  assert.equal(page.app.validateStep(6),true);
});

check('Success keeps filled bio-data for print and blocks further saving or submitting',()=>{
  const page=browser();const name=page.document.querySelector('[name="full_name"]');name.value='Test Seafarer';
  const card=page.document.querySelector('.apply-card');const file=page.document.getElementById('cvFile');file.value='C:\\fakepath\\TestCV.pdf';
  page.app.renderSuccessView('SS-APP-2026-ABCDEF123456','/download_application.php?token='+'a'.repeat(64));
  assert.equal(page.document.querySelector('.application-print-copy .apply-card'),card);
  assert.equal(name.value,'Test Seafarer');assert.ok(name.closest('fieldset[disabled]'));
  assert.equal(file.value,'');assert.ok(file.closest('.application-upload'));
  assert.ok(page.document.querySelector('.application-success-view'));
  assert.match(page.document.querySelector('.submission-print-reference').textContent,/ABCDEF123456/);
  const saves=page.saves,timers=page.timers;page.app.scheduleAutosave();page.app.saveDraft();
  assert.equal(page.saves,saves);assert.equal(page.timers,timers);
  let prevented=false;
  const form=page.document.getElementById('rpsApplicationForm');
  const handlers=page.events.get(form).submit;
  handlers[0]({preventDefault:()=>{prevented=true;}});assert.equal(prevented,true);
  const css=fs.readFileSync(path.join(root,'css/apply.css'),'utf8');
  assert.match(css,/\.application-print-copy\s*\{\s*display:\s*none/);
  assert.match(css,/@media print[\s\S]*\.application-success-view\s*\{\s*display:\s*none !important/);
  assert.match(css,/@media print[\s\S]*\.application-print-copy\s*\{\s*display:\s*block !important/);
});

check('Forward wizard tab jumps validate all intermediate steps before advancing',()=>{
  const page=browser();
  page.app.initStepNavigation();
  const wizardNav=page.document.getElementById('wizardStepsNav');
  const stepTab8=page.document.getElementById('stepTab8');
  page.events.get(wizardNav).click[0]({target:stepTab8});
  assert.equal(page.app.getCurrentStep(),1);

  for(const[name,spec]of Object.entries(schema.fields)){
    if(spec.step!==1||!spec.required)continue;
    const controls=page.document.querySelectorAll(`[name="${name}"]`);
    const sampleVal=spec.enum?spec.enum[0]:spec.type==='date'?'1990-05-01':spec.type==='email'?'seafarer@example.com':spec.type==='phone'?'+91 9876543210':(spec.type==='number'||spec.type==='integer')?'175':'Valid Value';
    controls.forEach(c=>{
      if(c.type==='radio')c.checked=(c.value===sampleVal);
      else c.value=sampleVal;
    });
  }
  const medNo=page.document.querySelector('[name="medical_signoff"][value="No"]');
  const medYes=page.document.querySelector('[name="medical_signoff"][value="Yes"]');
  medNo.checked=false;
  medYes.checked=true;
  page.app.checkConditionalReveals();

  page.events.get(wizardNav).click[0]({target:stepTab8});
  assert.equal(page.app.getCurrentStep(),2);
});

check('Reset Form Draft clears conditional medical required states, hidden signatureData, and pending autosaveTimer',()=>{
  const page=browser();
  const medNo=page.document.querySelector('[name="medical_signoff"][value="No"]');
  const medYes=page.document.querySelector('[name="medical_signoff"][value="Yes"]');
  medNo.checked=false;
  medYes.checked=true;
  page.app.checkConditionalReveals();
  const medVessel=page.document.querySelector('[name="med_vessel_name"]');
  assert.equal(medVessel.required,true);

  const sigData=page.document.getElementById('signatureData');
  sigData.value='data:image/png;base64,fakePayload';
  page.app.addFamilyRow();
  page.app.saveDraft();
  page.app.scheduleAutosave();
  const scheduledTimerId=page.timers;
  assert.ok(page.sessionStorage.getItem('seaandseas_rps01a_draft'));

  const clearBtn=page.document.getElementById('clearDraftBtn');
  page.events.get(clearBtn).click[0]({});

  assert.ok(page.clearedTimers.includes(scheduledTimerId));
  assert.equal(page.sessionStorage.getItem('seaandseas_rps01a_draft'),null);
  assert.equal(sigData.value,'');
  assert.equal(medVessel.required,false);
  assert.equal(page.document.getElementById('familyTableBody').children.length,1);
});

check('SignaturePad supports silent init, undo(), and returns strokeCount/inkPercent/error fields',()=>{
  const strokeEvents=[];
  const alphaBuffer=new Uint8ClampedArray(420*140*4);
  for(let i=0;i<220;i++)alphaBuffer[i*4+3]=255;
  const ctx={
    setTransform:()=>{},clearRect:()=>{},beginPath:()=>{},moveTo:()=>{},lineTo:()=>{},stroke:()=>{},
    getImageData:()=>({data:alphaBuffer})
  };
  const canvas={
    width:420,height:140,
    getBoundingClientRect:()=>({width:420,height:140,left:0,top:0}),
    getContext:()=>ctx,
    addEventListener:()=>{},
    toDataURL:()=>'data:image/png;base64,testSig'
  };
  const sigWindow={devicePixelRatio:1,addEventListener:()=>{}};
  const sigContext=vm.createContext({window:sigWindow});
  vm.runInContext(fs.readFileSync(path.join(root,'js/signature-pad.js'),'utf8'),sigContext,{filename:'js/signature-pad.js'});

  const pad=new sigWindow.SignaturePad(canvas,{onStrokeEnd:res=>strokeEvents.push(res)});
  assert.equal(strokeEvents.length,0);
  const blankValidation=pad.validate();
  assert.equal(blankValidation.valid,false);
  assert.ok(typeof blankValidation.error==='string'&&blankValidation.error.length>0);

  const stroke1=Array.from({length:12},(_,i)=>({x:10+i*10,y:20+i}));
  const stroke2=Array.from({length:12},(_,i)=>({x:20+i*10,y:60+i}));
  pad.strokes=[stroke1,stroke2];
  pad.points=[...stroke1,...stroke2];
  pad.hasDrawn=true;

  const validRes=pad.validate();
  assert.equal(validRes.valid,true);
  assert.equal(validRes.strokeCount,2);
  assert.ok(typeof validRes.inkPercent==='number'&&validRes.inkPercent>0);

  assert.equal(pad.undo(),true);
  assert.equal(pad.strokes.length,1);
  assert.equal(pad.points.length,12);
  assert.equal(pad.undo(),true);
  assert.equal(pad.hasDrawn,false);
  assert.equal(pad.undo(),false);
});

check('Step 4 enforces all Indian CDC sub-fields while Step 5 allows optional STCW blanks',()=>{
  const cdcErrors=Validation.validate({indos_number:'09NL1234',cdc_indian_no:'MUM-123456'},schema,4);
  for(const k of['cdc_indian_doi','cdc_indian_doe','cdc_indian_poi'])assert.ok(cdcErrors[k],k);
  assert.deepEqual(Validation.validate({},schema,5),{});
});

check('Step 8 surfaces specific CV, signature, and multi-blocker checklist messages',()=>{
  const page=browser();
  page.app.initFieldListeners();
  for(const[name,spec]of Object.entries(schema.fields)){
    if(spec.step!==8||!spec.required)continue;
    const c=page.document.querySelector(`[name="${name}"]`);
    if(!c)continue;
    if(c.type==='checkbox')c.checked=true;
    else if(spec.enum)c.value=spec.enum[0];
    else if(spec.type==='date')c.value='2025-01-01';
    else if(spec.type==='ifsc'||spec.type==='bank_code')c.value='SBIN0001234';
    else if(spec.type==='account')c.value='123456789012';
    else c.value='Valid Value';
  }
  const fullName=page.document.querySelector('[name="full_name"]');
  const sigName=page.document.querySelector('[name="digital_signature_name"]');
  fullName.value='Arjun Nair';
  sigName.value='Arjun Nair';

  const cvInput=page.document.getElementById('cvFile');
  const dropBox=page.document.getElementById('fileDropBox');
  const alertBox=page.document.getElementById('appAlertBox');

  // 1. Missing CV only
  assert.equal(page.app.validateStep(8),false);
  assert.ok(dropBox.className.includes('field-invalid'));
  assert.match(alertBox.textContent,/Please upload your CV \/ Resume \(PDF, DOC, or DOCX, max 10 MB\) before submitting Form RPS 01-A\./);

  // 2. Invalid CV type triggers immediate unsupported-format guidance
  cvInput.files=[{name:'resume.txt',size:1024}];
  page.events.get(cvInput).change[0]({});
  assert.match(alertBox.textContent,/Unsupported CV format or file exceeds 10 MB/);
  assert.equal(page.app.validateStep(8),false);
  assert.match(alertBox.textContent,/Unsupported CV format or file exceeds 10 MB/);

  // 3. Valid CV attached, signature enabled & unverified
  cvInput.files=[{name:'resume.pdf',size:20480}];
  page.events.get(cvInput).change[0]({});
  page.app.setAppSettings({enable_applicant_signature:true});
  assert.equal(page.app.validateStep(8),false);
  assert.ok(page.document.getElementById('signatureCard').className.includes('field-invalid'));
  assert.match(alertBox.textContent,/Please draw and verify your signature in the signature box before submitting Form RPS 01-A\./);

  // 4. Multiple incomplete items: combined fallback + checklist
  cvInput.files=[];
  page.events.get(cvInput).change[0]({});
  sigName.value='';
  assert.equal(page.app.validateStep(8),false);
  assert.match(alertBox.textContent,/Submission stopped: please attach your CV\/Resume, verify your signature, and complete all required \(\*\) fields marked below\./);
  assert.match(alertBox.textContent,/Missing:.*CV \/ Resume file.*Signature not verified/s);
});

(async()=>{
  const faceCtx=vm.createContext({
    window:{},
    fetch:async()=>{throw new Error('Network disabled');},
    atob:b64=>Buffer.from(b64,'base64').toString('binary'),
    Int8Array,Float32Array,Uint8Array,DataView,ArrayBuffer,Math,console,
    document:{
      createElement:()=>({
        width:180,height:220,
        getContext:()=>({
          fillStyle:'',fillRect:()=>{},drawImage:()=>{},
          getImageData:(x,y,w,h)=>({data:new Uint8ClampedArray(w*h*4).fill(240)})
        })
      })
    }
  });
  faceCtx.window=faceCtx;
  vm.runInContext(fs.readFileSync(path.join(root,'js/face-detector.js'),'utf8'),faceCtx,{filename:'js/face-detector.js'});
  const classifier=await faceCtx.window.FaceDetectorEngine.init();
  assert.equal(typeof classifier,'function');
  const res=await faceCtx.window.FaceDetectorEngine.verifyPassportPhoto({naturalWidth:180,naturalHeight:220});
  assert.notEqual(res.engineUnavailable,true);
  passes++;
  console.log('PASS FaceDetectorEngine initializes offline from embedded cascade without fetch');

  // Verify vignette studio backdrop handling vs pitch-dark background rejection
  const vignetteCtx={
    fillStyle:'',fillRect:()=>{},drawImage:()=>{},
    getImageData:(x,y,w,h)=>{
      const out=new Uint8ClampedArray(w*h*4);
      const isOuterCorner=(y<15&&(x<15||x>=100));
      const [r,g,b]=isOuterCorner?[20,42,58]:[45,105,130];
      for(let i=0;i<w*h;i++){out[i*4]=r;out[i*4+1]=g;out[i*4+2]=b;out[i*4+3]=255;}
      return {data:out};
    }
  };
  const pitchBlackCtx={
    fillStyle:'',fillRect:()=>{},drawImage:()=>{},
    getImageData:(x,y,w,h)=>{
      const out=new Uint8ClampedArray(w*h*4);
      for(let i=0;i<w*h;i++){out[i*4]=10;out[i*4+1]=10;out[i*4+2]=10;out[i*4+3]=255;}
      return {data:out};
    }
  };
  let activeBgCtx=vignetteCtx;
  const bgTestCtx=vm.createContext({
    window:{FaceDetector:class{async detect(){return [{boundingBox:{x:45,y:40,width:90,height:95}}];}}},
    fetch:async()=>{throw new Error('offline');},
    atob:b64=>Buffer.from(b64,'base64').toString('binary'),
    Int8Array,Float32Array,Uint8Array,DataView,ArrayBuffer,Math,console,
    document:{createElement:()=>({width:120,height:120,getContext:()=>activeBgCtx})}
  });
  bgTestCtx.window.window=bgTestCtx.window;
  vm.runInContext(fs.readFileSync(path.join(root,'js/face-detector.js'),'utf8'),bgTestCtx,{filename:'js/face-detector.js'});
  const studioRes=await bgTestCtx.window.FaceDetectorEngine.verifyPassportPhoto({naturalWidth:180,naturalHeight:220});
  assert.equal(studioRes.verified,true);
  activeBgCtx=pitchBlackCtx;
  const darkRes=await bgTestCtx.window.FaceDetectorEngine.verifyPassportPhoto({naturalWidth:180,naturalHeight:220});
  assert.equal(darkRes.verified,false);
  passes++;
  console.log('PASS Studio vignette backdrops pass while pitch-dark backgrounds are rejected');

  // Verify SignaturePad.cropAndCleanCanvas strips white paper backgrounds and crops tightly
  const createdCanvases=[];
  const makePixels=(w,h,paintFn)=>{
    const data=new Uint8ClampedArray(w*h*4);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y*w+x)*4;const [r,g,b,a]=paintFn(x,y);
      data[i]=r;data[i+1]=g;data[i+2]=b;data[i+3]=a;
    }
    return data;
  };
  const srcPixels=makePixels(200,80,(x,y)=>(x>=60&&x<=119&&y>=30&&y<=44)?[10,25,60,255]:[250,250,250,255]);
  const sigPadCtx=vm.createContext({
    window:{devicePixelRatio:1},
    console,Math,Uint8ClampedArray,
    document:{
      createElement:()=>{
        const obj={
          width:0,height:0,
          _data:null,
          getContext:()=>({
            drawImage:()=>{
              if(!obj._data)obj._data=new Uint8ClampedArray(srcPixels);
            },
            getImageData:()=>({data:obj._data}),
            putImageData:(imgData)=>{obj._data=imgData.data;}
          }),
          toDataURL:()=>`data:image/png;base64,cropped_${obj.width}x${obj.height}`
        };
        createdCanvases.push(obj);
        return obj;
      }
    }
  });
  sigPadCtx.window.window=sigPadCtx.window;
  vm.runInContext(fs.readFileSync(path.join(root,'js/signature-pad.js'),'utf8'),sigPadCtx,{filename:'js/signature-pad.js'});
  const cleaned=sigPadCtx.window.SignaturePad.cropAndCleanCanvas(
    {width:200,height:80},
    {stripLightBackground:true,padding:6,returnMetrics:true}
  );
  assert.equal(cleaned.width,72); // 60px ink + 6px*2 padding
  assert.equal(cleaned.height,27); // 15px ink + 6px*2 padding
  const workData=createdCanvases[0]._data;
  assert.equal(workData[3],0,'Corner white paper pixel should become transparent');
  assert.equal(workData[(35*200+80)*4+3],255,'Ink pixel should remain opaque');
  passes++;
  console.log('PASS SignaturePad strips paper background and crops tightly around signature ink');

  console.log('\n'+passes+' frontend regression checks passed.');
})().catch(err=>{console.error(err);process.exitCode=1;});
