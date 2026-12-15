const assert=require('node:assert/strict');
const fs=require('node:fs');const os=require('node:os');const path=require('node:path');
const {spawn,spawnSync}=require('node:child_process');const crypto=require('node:crypto');
const Zip=require('jszip');const {DOMParser}=require('@xmldom/xmldom');
const schema=require('../js/application-schema.json');const Validation=require('../js/application-validation');
const root=path.resolve(__dirname,'..');const temp=fs.mkdtempSync(path.join(os.tmpdir(),'seaandseas-test-'));
const output=path.join(root,'test-output');fs.mkdirSync(output,{recursive:true});
const hash=spawnSync('php',['-r',"echo password_hash('Test-only-Password-938!', PASSWORD_DEFAULT);"],{encoding:'utf8'}).stdout;
const port=18000+crypto.randomInt(1000);let server;let cookie='';let csrf='';let passes=0;
function sample(all=false){
 const data={};for(const[k,s]of Object.entries(schema.fields))data[k]=s.required||all?(s.enum?.[0]||({date:'2020-01-01',email:'arjun.nair@example.test',phone:'+91 9876543210',number:k==='height_cm'?'178':'76',integer:'12',consent:'on',ifsc:'SBIN0001234',bank_code:'SBIN0001234',account:'123456789012'}[s.type])||'Submitted '+k.replaceAll('_',' ')):'';
 Object.assign(data,{full_name:'Arjun Nair',digital_signature_name:'Arjun Nair',position_applied:'2nd Officer',dob:'1992-05-18',pob:'Kochi',nationality:'Indian',marital_status:'Married',date_availability:'2026-11-01',nearest_airport:'Kochi International Airport',permanent_address:'24 Marine Road, Kochi, Kerala',kin_name:'Meera Nair',kin_relationship:'Wife',kin_address:'24 Marine Road, Kochi, Kerala',trading_areas:'Indian Ocean and Arabian Gulf',boiler_suit_size:'42 (L)',shoe_size:'UK 9',last_drawn_wages:'USD 4500/month',expected_wages:'USD 4800/month',bank_holder_name:'Arjun Nair',bank_name:'State Bank of India',signature_place:'Kochi',signature_date:'2026-10-06',passport_no:'Z1234567',passport_doi:'2020-01-01',passport_doe:'2030-01-01',passport_poi:'Kochi',cdc_indian_no:'MUM123456',cdc_indian_doi:'2020-01-01',cdc_indian_doe:'2030-01-01',cdc_indian_poi:'Mumbai',indos_number:'12NL1234',us_visa_type:all?'C1/D':'None'});
 if(!all)for(const k of['medical_signoff','medical_unfit_disease','medical_addiction','medical_psychiatric','med_malaria','med_diabetes','med_epilepsy','med_nervous','med_hepatitis'])data[k]='No';
 if(all){data.medical_signoff='Yes';for(const k of['medical_unfit_disease','medical_addiction','medical_psychiatric','med_malaria','med_diabetes','med_epilepsy','med_nervous','med_hepatitis']){data[k]='Yes';data[k+'_details']='Assessed and treated; fit for duty following medical review.';}data.med_vessel_name='MV Ocean Pearl';data.med_occurrence_date='2022-02-03';data.med_description='Minor ankle injury; treated and cleared for duty.';data.nri_account_no='123456789099';}
 const family=[{fam_rel:'Wife',fam_name:'Meera Nair',fam_anniv:'2018-02-14',fam_dob:'1994-07-09',fam_ppt:'P7654321',fam_doi:'2021-01-01',fam_poi:'Kochi',fam_doe:'2031-01-01',fam_ecnr:'YES'},{fam_rel:'Child (F)',fam_name:'Anaya Nair',fam_dob:'2020-03-10'}];
 const sea=[1,2].map(n=>({sea_owner:'Ocean Fleet Management',sea_vessel:n===1?'MV Ocean Pearl':'MV Coral Wave',sea_built:'2014',sea_type:'Oil Tanker',sea_grt:'42000',sea_dwt:'75000',sea_engine:'MAN B&W',sea_bhp:'12000',sea_rank:'Second Officer',sea_from:n===1?'2025-01-01':'2024-01-01',sea_to:n===1?'2025-07-01':'2024-07-01',sea_total:'tampered client duration',sea_reason:'Contract completed'}));
 const groups={licences:[{licence_flag:'Singapore',licence_rank:'Second Officer',licence_no:'COC-SG-009',licence_doi:'2024-01-01',licence_doe:'2029-01-01',licence_poi:'Maritime and Port Authority'}],family,sea_service:sea,education:[{edu_school:'Maritime Academy Kochi',edu_from:'2009-06-01',edu_to:'2013-05-01',edu_degree:'BSc Nautical Science'}],visas:[{visa_name:'Schengen crew visa S12345',visa_doi:'2025-01-01',visa_poi:'Mumbai',visa_doe:'2027-01-01'}],certificates:[{certificate_name:'Indian STCW additional refresher',certificate_no:'REF-001',certificate_doi:'2025-02-01',certificate_doe:'2030-02-01',certificate_by:'Approved Maritime Institute'},{certificate_name:'Foreign licence – Second Officer',certificate_no:'LIC-002',certificate_doi:'2024-01-01',certificate_doe:'2029-01-01',certificate_by:'Flag Administration'}]};
 for(const[g,s]of Object.entries(schema.repeats))data[s.key]=JSON.stringify(groups[g]);return data;
}
const cv=Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF');
async function submit(data,key=crypto.randomUUID(),file=cv,name='Arjun_CV.pdf',photo=null,sigData=null,sigFile=null){
 const body=new FormData();for(const[k,v]of Object.entries(data))body.set(k,v);body.set('application_type','full_rps_01_a');body.set('cv_file',new Blob([file],{type:'application/pdf'}),name);
 if(photo)body.set('applicant_photo',new Blob([photo.buffer],{type:photo.type||'image/jpeg'}),photo.name||'photo.jpg');
 if(sigData)body.set('signature_data',sigData);
 if(sigFile)body.set('signature_file',new Blob([sigFile.buffer],{type:sigFile.type||'image/png'}),sigFile.name||'signature.png');
 const r=await fetch('http://127.0.0.1:'+port+'/submit_application.php',{method:'POST',headers:{'Idempotency-Key':key},body});return {status:r.status,body:await r.json()};
}
async function api(route,body,token=csrf){const r=await fetch('http://127.0.0.1:'+port+'/api/'+route,{method:body?'POST':'GET',headers:{...(cookie?{Cookie:cookie}:{}),...(body?{'Content-Type':'application/json','X-CSRF-Token':token}:{})},...(body?{body:JSON.stringify(body)}:{})});if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie').split(';')[0];return {status:r.status,body:await r.json(),setCookie:r.headers.get('set-cookie')};}
function check(name,fn){fn();passes++;console.log('PASS '+name);}
function matrix(doc){return Array.from(doc.getElementsByTagName('w:tbl')).map(t=>Array.from(t.childNodes).filter(n=>n.nodeName==='w:tr').map(r=>Array.from(r.childNodes).filter(n=>n.nodeName==='w:tc')));}
function text(node){return Array.from(node.getElementsByTagName('w:t')).map(n=>n.textContent).join('');}
async function start(serverRoot=root){
 server=spawn('php',['-d','upload_max_filesize=10M','-d','post_max_size=12M','-S','127.0.0.1:'+port,'scripts/php-router.php'],{cwd:serverRoot,env:{...process.env,APP_ENV:'local',APPLICATION_PRIVATE_DIR:path.join(temp,'private'),ADMIN_USERNAME:'teststaff',ADMIN_PASSWORD_HASH:hash},stdio:['ignore','ignore','pipe']});
 fs.writeFileSync(path.join(temp,'server.log'),'');server.stderr.on('data',v=>fs.appendFileSync(path.join(temp,'server.log'),v));
 for(let i=0;i<50;i++){try{const r=await fetch('http://127.0.0.1:'+port+'/apply');if(r.ok)return;}catch{}await new Promise(r=>setTimeout(r,100));}throw new Error('PHP server did not start');
}
async function main(){
 await start();
 check('IIS denies legacy applicant records and QA files while allowing the public schema',()=>{const config=fs.readFileSync(path.join(root,'web.config'),'utf8');const pattern=/<rule name="Block application internals"[\s\S]*?<match url="([^"]+)"/.exec(config)[1];const deny=new RegExp(pattern,'i');for(const route of['applications_roster.json','test-output/sample-application.docx','scratch/qa.html','.env','uploads/cv.pdf','includes/application_bootstrap.php'])assert.ok(deny.test(route),route);for(const route of['js/application-schema.json','api.php','download_application.php','apply.html','admin.html'])assert.ok(!deny.test(route),route);});
 const html=fs.readFileSync(path.join(root,'apply.html'),'utf8');const repeatFields=new Set(Object.values(schema.repeats).flatMap(s=>s.fields));
 check('Every form field has a mapping',()=>{for(const m of html.matchAll(/<(?:input|select|textarea)\b[^>]*name="([^"]+)"/g)){const k=m[1];assert.ok(schema.fields[k]||repeatFields.has(k.replace(/_\d+$/,''))||['_hp_trap','application_type','cv_file','applicant_photo','signature_file','signature_data'].includes(k),k);}for(const k of Object.keys(schema.fields))assert.ok(html.includes('name="'+k+'"'),k);});
 const basic=sample();check('Client validation accepts realistic optional blanks',()=>assert.deepEqual(Validation.validate(basic,schema),{}));
 const key=crypto.randomUUID();const result=await submit(basic,key);check('Applicant saved and DOCX generated',()=>{assert.equal(result.status,200,JSON.stringify(result.body));assert.equal(result.body.success,true);assert.match(result.body.refNumber,/^SS-APP-\d{4}-[A-F0-9]{12}$/);});
 let response=await fetch('http://127.0.0.1:'+port+result.body.downloadUrl);const buffer=Buffer.from(await response.arrayBuffer());fs.writeFileSync(path.join(output,'sample-application.docx'),buffer);
 const source=await Zip.loadAsync(fs.readFileSync(path.join(root,schema.template)));const generated=await Zip.loadAsync(buffer);const xml=await generated.file('word/document.xml').async('string');const doc=new DOMParser().parseFromString(xml,'text/xml');const m=matrix(doc);
 check('Correct cells, optional blanks, family, visas, wages and bank',()=>{assert.equal(text(m[1][2][1]),'Arjun Nair');assert.equal(text(m[3][4][4]),'');assert.equal(text(m[3][4][5]),'');assert.equal(text(m[1][22][1]),'Meera Nair');assert.equal(text(m[1][23][1]),'Anaya Nair');assert.equal(text(m[7][3][12]),'6M 0D');assert.equal(text(m[7][4][2]),'MV Coral Wave');assert.equal(text(m[10][6][2]),'123456789012');assert.equal(text(m[11][3][2]),'');assert.ok(xml.includes('USD 4800/month'));assert.ok(xml.includes('REF-001'));assert.ok(xml.includes('Schengen crew visa'));assert.equal(text(m[5][23][2]),'COC-SG-009');assert.ok(!xml.includes('{{'));});
 const original=new DOMParser().parseFromString(await source.file('word/document.xml').async('string'),'text/xml');
 check('Logo, headers, footers, styles, relationships and declaration preserved',()=>{const declarations=d=>Array.from(d.getElementsByTagName('w:p')).map(text).filter(t=>t.startsWith('I declare')||t.startsWith('I hereby')||t.startsWith('I understand'));assert.deepEqual(declarations(doc),declarations(original));assert.ok(xml.includes('FOR SEA &amp; SEAS SHIPPING PRIVATE LIMITED'));assert.ok(xml.includes('06-Oct-2026'));});
 const footerGen=await generated.file('word/footer1.xml').async('string');
 const footerSrc=await source.file('word/footer1.xml').async('string');
 check('Footer fixes Page number spacing cleanly',()=>{assert.ok(footerGen.includes('>Page </w:t>'));assert.equal(footerGen,footerSrc.replace('>Page</w:t>','>Page </w:t>'));});
 for(const name of Object.keys(source.files).filter(n=>!source.files[n].dir&&n!=='word/document.xml'&&n!=='word/footer1.xml'))assert.deepEqual(await generated.file(name).async('nodebuffer'),await source.file(name).async('nodebuffer'),name);
 passes++;console.log('PASS All other non-document package parts are byte-identical');
 const retry=await submit(basic,key);check('Idempotent retry returns same application',()=>assert.equal(retry.body.refNumber,result.body.refNumber));
 const altered=await submit({...basic,pob:'Mumbai'},key);check('Changed retry payload rejected',()=>assert.equal(altered.status,409));
 const invalid=await submit({...basic,medical_signoff:'Yes',phone:'wrong',passport_doi:'2035-01-01',nri_ifsc_swift:'invalid-code',declaration_truth:''});check('Server rejects conditional, phone, dates and declaration errors',()=>{assert.equal(invalid.status,422);for(const k of['med_description','phone','passport_doe','nri_ifsc_swift','declaration_truth'])assert.ok(invalid.body.errors[k],k);});
 const medicalYes={...basic};for(const k of['medical_signoff','medical_unfit_disease','medical_addiction','medical_psychiatric','med_malaria','med_diabetes','med_epilepsy','med_nervous','med_hepatitis'])medicalYes[k]=' \tYes \n';
 const medicalWhitespace=await submit(medicalYes);check('All nine normalized medical Yes answers still require their details',()=>{assert.equal(medicalWhitespace.status,422);for(const k of['med_vessel_name','med_occurrence_date','med_description','medical_unfit_disease_details','medical_addiction_details','medical_psychiatric_details','med_malaria_details','med_diabetes_details','med_epilepsy_details','med_nervous_details','med_hepatitis_details'])assert.ok(medicalWhitespace.body.errors[k],k);});
 const badFile=await submit(basic,crypto.randomUUID(),Buffer.from('not a pdf'));check('Spoofed CV rejected',()=>assert.equal(badFile.status,422));
 const badPhoto=await submit(basic,crypto.randomUUID(),cv,'Arjun_CV.pdf',{buffer:Buffer.from('not an image'),type:'text/plain',name:'fake.jpg'});
 check('Spoofed photo rejected',()=>assert.equal(badPhoto.status,422));
 const widePhotoPath=path.join(output,'test-wide.jpg');
 spawnSync('php',['-r',`$im=imagecreatetruecolor(400,100);imagefilledrectangle($im,0,0,400,100,imagecolorallocate($im,240,240,240));imagejpeg($im,'${widePhotoPath.replace(/'/g,"\\\\\\'")}');`]);
 const wideBuf=fs.readFileSync(widePhotoPath);
 const badRatioPhoto=await submit(basic,crypto.randomUUID(),cv,'Arjun_CV.pdf',{buffer:wideBuf,type:'image/jpeg',name:'banner.jpg'});
 check('Invalid aspect ratio photo rejected',()=>assert.equal(badRatioPhoto.status,422));
 const badSig=await submit(basic,crypto.randomUUID(),cv,'Arjun_CV.pdf',null,'invalid-signature-data');
 check('Spoofed signature rejected',()=>assert.equal(badSig.status,422));

 const tooMany=await submit({...basic,sea_service_json:JSON.stringify(Array(11).fill(JSON.parse(basic.sea_service_json)[0]))});check('More than ten vessels rejected',()=>assert.equal(tooMany.status,422));
 let unauth=await api('admin/applications');check('Unauthenticated staff API rejected',()=>assert.equal(unauth.status,401));
 const directUrl=route=>'http://127.0.0.1:'+port+'/api.php?route='+encodeURIComponent(route);
 let direct=await fetch(directUrl('admin/me'));check('Direct PHP staff endpoint denies unauthenticated requests',()=>assert.equal(direct.status,401));
 const incorrect=await api('admin/login',{username:'teststaff',password:'Incorrect-password'});check('Incorrect staff password is rejected',()=>assert.equal(incorrect.status,401));
 const login=await api('admin/login',{username:'teststaff',password:'Test-only-Password-938!'});csrf=login.body.csrf;check('Staff password hash and HttpOnly session authentication',()=>{assert.equal(login.status,200);assert.ok(cookie);assert.ok(csrf);assert.match(login.setCookie,/HttpOnly/i);assert.match(login.setCookie,/SameSite=Strict/i);});
 const listing=await api('admin/applications');const id=listing.body.items[0].id;check('Search/list contains no passport, bank, medical data or tokens',()=>{assert.equal(listing.body.total,1);assert.ok(!JSON.stringify(listing.body).includes('Z1234567'));assert.ok(!('downloadToken'in listing.body.items[0]));});
 for(const search of['+91 9876543210','9876543210','(987) 654-3210']){const phoneSearch=await api('admin/applications?search='+encodeURIComponent(search));check('Phone search matches '+search,()=>{assert.equal(phoneSearch.status,200);assert.equal(phoneSearch.body.total,1);assert.equal(phoneSearch.body.items[0].id,id);});}
 direct=await fetch(directUrl('admin/applications')+'&search=Arjun',{headers:{Cookie:cookie}});check('Direct PHP staff route retains authentication and search query',()=>{assert.equal(direct.status,200);});assert.equal((await direct.json()).total,1);
 const detail=await api('admin/applications/'+id);check('Complete structured data securely retained',()=>{assert.equal(detail.body.application.rawData.family_json.length,2);assert.equal(detail.body.application.rawData.sea_service_json[0].sea_total,'6M 0D');assert.equal(detail.body.application.rawData.certificates_json.length,2);assert.equal(detail.body.application.rawData.licences_json[0].licence_no,'COC-SG-009');});
 const csrfFail=await api('admin/applications/'+id+'/status',{status:'shortlisted'},'');check('CSRF-free mutation denied',()=>assert.equal(csrfFail.status,403));
 const status=await api('admin/applications/'+id+'/status',{status:'shortlisted'});check('Authorized review update succeeds',()=>assert.equal(status.status,200));
 const download=await fetch('http://127.0.0.1:'+port+'/api/admin/applications/'+id+'/download/docx',{headers:{Cookie:cookie}});check('Staff DOCX download works',()=>assert.equal(download.status,200));
 direct=await fetch(directUrl('admin/applications/'+id+'/download/docx'),{headers:{Cookie:cookie}});check('Direct PHP staff DOCX download works',()=>assert.equal(direct.status,200));
 const publicSettings=await (await fetch('http://127.0.0.1:'+port+'/api.php?route=settings')).json();
 check('Public intake settings default to off',()=>{assert.equal(publicSettings.success,true);assert.equal(publicSettings.settings.enable_applicant_photo,false);assert.equal(publicSettings.settings.enable_applicant_signature,false);});
 const unauthSettings=await fetch('http://127.0.0.1:'+port+'/api.php?route=admin/settings');
 check('Unauthenticated admin settings request denied',()=>assert.equal(unauthSettings.status,401));
 const updateSettings=await api('admin/settings',{enable_applicant_photo:true,enable_applicant_signature:true});
 check('Staff can update intake settings',()=>{assert.equal(updateSettings.status,200);assert.equal(updateSettings.body.settings.enable_applicant_photo,true);assert.equal(updateSettings.body.settings.enable_applicant_signature,true);});
 const refreshedPublic=await (await fetch('http://127.0.0.1:'+port+'/api.php?route=settings')).json();
 check('Public settings reflect staff updates',()=>{assert.equal(refreshedPublic.settings.enable_applicant_photo,true);assert.equal(refreshedPublic.settings.enable_applicant_signature,true);});
 await api('admin/settings',{enable_applicant_photo:false,enable_applicant_signature:false});
 for(const route of['/data/applications.db','/storage/applications/test.docx','/uploads/cv.pdf','/includes/application_bootstrap.php','/.env','/NEW-APPLICATION-FORMAT-1.docx','/'+encodeURIComponent(schema.template),'/applications_roster.json','/test-output/sample-application.docx','/scratch/qa.html']){const r=await fetch('http://127.0.0.1:'+port+route);assert.equal(r.status,403,route);}passes++;console.log('PASS Private routes are blocked');
 const full=sample(true);check('Client validates every mapped populated field',()=>assert.deepEqual(Validation.validate(full,schema),{}));const fullResult=await submit(full);check('Full template application submitted',()=>assert.equal(fullResult.status,200,JSON.stringify(fullResult.body)));
 const fullBuffer=Buffer.from(await(await fetch('http://127.0.0.1:'+port+fullResult.body.downloadUrl)).arrayBuffer());fs.writeFileSync(path.join(output,'full-application.docx'),fullBuffer);
 const fullZip=await Zip.loadAsync(fullBuffer);const fullDoc=new DOMParser().parseFromString(await fullZip.file('word/document.xml').async('string'),'text/xml');const fullMatrix=matrix(fullDoc);
 check('Every mapped scalar lands in its exact cell',()=>{for(const[k,s]of Object.entries(schema.fields)){if(!s.cell||!full[k])continue;const[t,originalRow,c]=s.cell;let r=originalRow;for(const spec of Object.values(schema.repeats))if(spec.table===t&&originalRow>=spec.start+spec.capacity)r+=Math.max(0,JSON.parse(full[spec.key]).length-spec.capacity);const v=s.type==='date'?new Date(full[k]).toLocaleDateString('en-GB',{day:'2-digit',month:'short',year:'numeric',timeZone:'UTC'}).replaceAll(' ','-'):full[k];assert.ok(text(fullMatrix[t][r][c]).includes(v),k+' -> '+text(fullMatrix[t][r][c]));}});
 const overflow=sample();overflow.family_json=JSON.stringify(Array.from({length:6},(_,i)=>({...JSON.parse(basic.family_json)[0],fam_name:'Family member '+(i+1)})));overflow.education_json=JSON.stringify(Array.from({length:5},(_,i)=>({...JSON.parse(basic.education_json)[0],edu_school:'Maritime school '+(i+1)})));const over=await submit(overflow);check('Family and education overflow supported',()=>assert.equal(over.status,200,JSON.stringify(over.body)));const overZip=await Zip.loadAsync(Buffer.from(await(await fetch('http://127.0.0.1:'+port+over.body.downloadUrl)).arrayBuffer()));const overXml=await overZip.file('word/document.xml').async('string');check('Overflow records in cloned rows are not lost',()=>{assert.ok(overXml.includes('Family member 6'));assert.ok(overXml.includes('Maritime school 5'));});fs.writeFileSync(path.join(output,'overflow-application.docx'),await overZip.generateAsync({type:'nodebuffer'}));
 const photoPath=path.join(output,'test-photo.jpg');const sigPath=path.join(output,'test-sig.png');
 if(!fs.existsSync(photoPath)||!fs.existsSync(sigPath)){
   spawnSync('php',['-r',`$im=imagecreatetruecolor(200,250);imagefilledrectangle($im,0,0,200,250,imagecolorallocate($im,240,240,240));imagejpeg($im,'${photoPath.replace(/'/g,"\\'")}');$s=imagecreatetruecolor(200,60);imagefilledrectangle($s,0,0,200,60,imagecolorallocate($s,255,255,255));imageline($s,20,30,180,30,imagecolorallocate($s,10,40,100));imagepng($s,'${sigPath.replace(/'/g,"\\'")}')`]);
 }
 const photoBuf=fs.readFileSync(photoPath);const sigBuf=fs.readFileSync(sigPath);
 const withMedia=await submit(basic,crypto.randomUUID(),cv,'Arjun_CV.pdf',{buffer:photoBuf,type:'image/jpeg',name:'passport.jpg'},'data:image/png;base64,'+sigBuf.toString('base64'));
 check('Submission with applicant photo and digital signature succeeds',()=>{assert.equal(withMedia.status,200);assert.equal(withMedia.body.success,true);});
 const mediaDocResp=await fetch('http://127.0.0.1:'+port+withMedia.body.downloadUrl);
 const mediaZip=await Zip.loadAsync(Buffer.from(await mediaDocResp.arrayBuffer()));
 const mediaXml=await mediaZip.file('word/document.xml').async('string');
 const mediaRelsXml=await mediaZip.file('word/_rels/document.xml.rels').async('string');
 const sigEntry=mediaZip.file('word/media/applicant_signature.png');
 const sigOutBuf=sigEntry?await sigEntry.async('nodebuffer'):Buffer.alloc(0);
 const sigMeta=sigOutBuf.length?JSON.parse(spawnSync('php',['-r',"$im=imagecreatefromstring(file_get_contents('php://stdin'));$rgba=imagecolorat($im,0,0);$alpha=($rgba>>24)&0x7F;echo json_encode(['w'=>imagesx($im),'h'=>imagesy($im),'alpha'=>$alpha]);"],{input:sigOutBuf,encoding:'utf8'}).stdout):{};
 check('DOCX embeds cropped transparent applicant photo and signature media',()=>{
   assert.ok(mediaZip.file('word/media/applicant_photo.jpg'));
   assert.ok(sigEntry);
   assert.ok(sigMeta.w<200&&sigMeta.h<60,JSON.stringify(sigMeta));
   assert.equal(sigMeta.alpha,127,'Expected transparent background alpha=127, got '+sigMeta.alpha);
   assert.ok(mediaRelsXml.includes('Id="rIdPhoto"'));
   assert.ok(mediaRelsXml.includes('Id="rIdSignature"'));
   assert.equal((mediaXml.match(/rIdPhoto/g)||[]).length,2);
   assert.ok(mediaXml.includes('rIdSignature'));
   assert.ok(!mediaXml.includes('<wp:posOffset>128905</wp:posOffset>'));
 });
 // Seed fictional completed records directly so pagination regressions do not consume the applicant rate limit.
 const fixtureStatuses=[...Array(52).fill('submitted'),...Array(4).fill('under_review'),...Array(3).fill('shortlisted'),'rejected'];
 const paginationSeed=spawnSync('php',['-r',`$d=new PDO('sqlite:'.$argv[1]);$d->setAttribute(PDO::ATTR_ERRMODE,PDO::ERRMODE_EXCEPTION);$s=$d->prepare("INSERT INTO applications(id,ref_number,full_name,position_applied,email,phone,indos_number,status,schema_version,data_json,idempotency_hash,payload_hash,submitted_at,updated_at,docx_path) VALUES(?,?,?,?,?,?,?,?,1,'{}',?,?,?,?,?)");foreach(json_decode($argv[2],true) as $i=>$status){$id=bin2hex(random_bytes(16));$s->execute([$id,'QA-PAGINATION-'.$i,'Pagination review fixture '.str_pad((string)$i,2,'0',STR_PAD_LEFT),'Master','pagination-'.$i.'@example.test','+91 8765432100','QA-PAGINATION-'.$i,$status,bin2hex(random_bytes(32)),hash('sha256','fixture-'.$i),'2026-10-01T00:00:00+00:00','2026-10-01T00:00:00+00:00','files/'.$id.'/application.docx']);}`,path.join(temp,'private','applications.sqlite'),JSON.stringify(fixtureStatuses)],{encoding:'utf8'});
 assert.equal(paginationSeed.status,0,paginationSeed.stderr);
 const fixtureRoute='admin/applications?search='+encodeURIComponent('Pagination review fixture');
 const firstPage=await api(fixtureRoute);const secondPage=await api(fixtureRoute+'&offset=50');
 check('Roster totals and status counts span every filtered page',()=>{assert.equal(firstPage.status,200);assert.equal(firstPage.body.items.length,50);assert.equal(firstPage.body.total,60);assert.deepEqual(firstPage.body.stats,{total:60,submitted:52,under_review:4,shortlisted:3,rejected:1,processing:0,failed:0});assert.equal(secondPage.body.items.length,10);assert.deepEqual(secondPage.body.stats,firstPage.body.stats);});
 const submittedPage=await api(fixtureRoute+'&status=submitted&offset=50');
 check('Status filters also constrain the aggregate counts',()=>{assert.equal(submittedPage.body.items.length,2);assert.deepEqual(submittedPage.body.stats,{total:52,submitted:52,under_review:0,shortlisted:0,rejected:0,processing:0,failed:0});});
 for(const item of submittedPage.body.items)assert.equal((await api('admin/applications/'+item.id+'/status',{status:'shortlisted'})).status,200);
 const movedPage=await api(fixtureRoute+'&status=submitted&offset=50');const movedTotals=await api(fixtureRoute);
 check('Status changes update counts and expose an emptied page boundary',()=>{assert.equal(movedPage.body.total,50);assert.equal(movedPage.body.items.length,0);assert.equal(movedPage.body.stats.submitted,50);assert.equal(movedTotals.body.stats.shortlisted,5);});
 const last=await api('admin/logout',{});check('Logout invalidates staff session',()=>assert.equal(last.status,200));assert.equal((await api('admin/me')).status,401);passes++;
 const max=sample();max.sea_service_json=JSON.stringify(Array.from({length:10},(_,i)=>({...JSON.parse(basic.sea_service_json)[0],sea_vessel:'Vessel '+(i+1)})));const maxResult=await submit(max);check('Ten vessels accepted',()=>assert.equal(maxResult.status,200));
 const expiredHash=crypto.createHash('sha256').update(maxResult.body.downloadUrl.split('token=')[1]).digest('hex');
 spawnSync('php',['-r',"$d=new PDO('sqlite:'.$argv[1]);$s=$d->prepare('UPDATE applications SET download_expires=1 WHERE download_hash=?');$s->execute([$argv[2]]);",path.join(temp,'private','applications.sqlite'),expiredHash]);
 const expired=await fetch('http://127.0.0.1:'+port+maxResult.body.downloadUrl);check('Expired capability cannot download',()=>assert.equal(expired.status,404));

 // RBAC, User Management, Password Lifecycle, Soft-Delete, Purge & 30-Day Auto-Purge Tests
 function makeClient(){
  let c='';let t='';
  return async(route,body=null)=>{
   const r=await fetch('http://127.0.0.1:'+port+'/api/'+route,{
    method:body!==null?'POST':'GET',
    headers:{...(c?{Cookie:c}:{}),...(body!==null?{'Content-Type':'application/json','X-CSRF-Token':t}:{})},
    ...(body!==null?{body:JSON.stringify(body)}:{})
   });
   const scList=typeof r.headers.getSetCookie==='function'?r.headers.getSetCookie():[];
   const latestCookie=scList.length?scList[scList.length-1]:r.headers.get('set-cookie');
   if(latestCookie)c=latestCookie.split(';')[0];
   const parsed=await r.json();if(parsed?.csrf)t=parsed.csrf;
   return {status:r.status,body:parsed};
  };
 }
 const superClient=makeClient();
 const superLogin=await superClient('admin/login',{username:'teststaff',password:'Test-only-Password-938!'});
 const superMe=await superClient('admin/me');
 check('Env root admin authenticates as superintendent_admin with full capabilities',()=>{
  assert.equal(superLogin.status,200);
  assert.equal(superMe.body.role,'superintendent_admin');
  assert.equal(superMe.body.capabilities.manage_users,true);
  assert.equal(superMe.body.capabilities.delete_applications,true);
 });

 const createdOfficer=await superClient('admin/users',{name:'Priya Menon',username:'officer1@seasshipping.test',role:'crewing_officer',status:'active'});
 const createdAuditor=await superClient('admin/users',{name:'Capt. S. Nair',username:'auditor1@seasshipping.test',role:'auditor',status:'active'});
 check('Superintendent Admin can create crewing_officer and auditor with one-time temporary passwords',()=>{
  assert.equal(createdOfficer.status,200,JSON.stringify(createdOfficer.body));
  assert.ok(createdOfficer.body.temporaryPassword.length>=10);
  assert.equal(createdOfficer.body.user.forcePasswordChange,true);
  assert.equal(createdAuditor.status,200,JSON.stringify(createdAuditor.body));
  assert.equal(createdAuditor.body.user.role,'auditor');
 });

 const selfDemote=await superClient('admin/users/'+(await superClient('admin/users')).body.users.find(u=>u.username==='teststaff').id+'/update',{role:'auditor',status:'disabled'});
 check('Superintendent Admin cannot demote or disable own account',()=>assert.equal(selfDemote.status,422));

 const officerClient=makeClient();
 const officerLogin=await officerClient('admin/login',{username:'officer1@seasshipping.test',password:createdOfficer.body.temporaryPassword});
 check('Temporary password login sets forcePasswordChange and blocks roster until updated',async()=>{
  assert.equal(officerLogin.status,200);
  assert.equal(officerLogin.body.forcePasswordChange,true);
 });
 const blockedApps=await officerClient('admin/applications');
 check('Forced password change blocks protected admin routes before completion',()=>{
  assert.equal(blockedApps.status,403);
  assert.equal(blockedApps.body.code,'PASSWORD_CHANGE_REQUIRED');
 });
 const weakChange=await officerClient('admin/change-password',{currentPassword:createdOfficer.body.temporaryPassword,newPassword:'weak',confirmPassword:'weak'});
 const wrongCur=await officerClient('admin/change-password',{currentPassword:'WrongPass123!',newPassword:'OfficerStrong#2026',confirmPassword:'OfficerStrong#2026'});
 const okChange=await officerClient('admin/change-password',{currentPassword:createdOfficer.body.temporaryPassword,newPassword:'OfficerStrong#2026',confirmPassword:'OfficerStrong#2026'});
 check('Password change validates current password and strength rules before unlocking',()=>{
  assert.equal(weakChange.status,422);
  assert.equal(wrongCur.status,422);
  assert.equal(okChange.status,200);
  assert.equal(okChange.body.forcePasswordChange,false);
 });
 const officerApps=await officerClient('admin/applications');
 const officerStatus=await officerClient('admin/applications/'+id+'/status',{status:'under_review'});
 check('Crewing Officer can view roster and update application status',()=>{
  assert.equal(officerApps.status,200);
  assert.equal(officerStatus.status,200);
 });
 const officerDenied=[
  await officerClient('admin/settings'),
  await officerClient('admin/settings',{enable_applicant_photo:true}),
  await officerClient('admin/users'),
  await officerClient('admin/audit'),
  await officerClient('admin/applications?archived=1'),
  await officerClient('admin/applications/'+id+'/delete',{confirmRef:detail.body.application.refNumber,reason:'Duplicate Entry',mode:'archive'})
 ];
 check('Crewing Officer is denied settings, user management, audit log, archive view, and deletion',()=>{
  for(const res of officerDenied)assert.equal(res.status,403);
 });

 const auditorClient=makeClient();
 await auditorClient('admin/login',{username:'auditor1@seasshipping.test',password:createdAuditor.body.temporaryPassword});
 await auditorClient('admin/change-password',{currentPassword:createdAuditor.body.temporaryPassword,newPassword:'AuditorStrong#2026',confirmPassword:'AuditorStrong#2026'});
 const auditorApps=await auditorClient('admin/applications');
 const auditorDetail=await auditorClient('admin/applications/'+id);
 const auditorDenied=[
  await auditorClient('admin/applications/'+id+'/status',{status:'rejected'}),
  await auditorClient('admin/settings',{enable_applicant_photo:true}),
  await auditorClient('admin/users'),
  await auditorClient('admin/audit'),
  await auditorClient('admin/applications/'+id+'/delete',{confirmRef:detail.body.application.refNumber,reason:'Duplicate Entry',mode:'archive'})
 ];
 check('Auditor has read-only access and receives 403 on all write/delete/admin endpoints',()=>{
  assert.equal(auditorApps.status,200);
  assert.equal(auditorDetail.status,200);
  for(const res of auditorDenied)assert.equal(res.status,403);
 });

 const disableAuditor=await superClient('admin/users/'+createdAuditor.body.user.id+'/update',{status:'disabled'});
 const auditorAfterDisable=await auditorClient('admin/applications');
 const auditorBlockedLogin=await makeClient()('admin/login',{username:'auditor1@seasshipping.test',password:'AuditorStrong#2026'});
 check('Disabling user immediately invalidates active session and blocks re-login',()=>{
  assert.equal(disableAuditor.status,200);
  assert.equal(auditorAfterDisable.status,401);
  assert.equal(auditorBlockedLogin.status,403);
 });

 const resetOfficer=await superClient('admin/users/'+createdOfficer.body.user.id+'/reset-password',{});
 const officerAfterReset=await officerClient('admin/applications');
 check('Admin password reset forces password change immediately on active user',()=>{
  assert.equal(resetOfficer.status,200);
  assert.ok(resetOfficer.body.temporaryPassword.length>=10);
  assert.equal(officerAfterReset.status,403);
  assert.equal(officerAfterReset.body.code,'PASSWORD_CHANGE_REQUIRED');
 });

 const purgeTarget=await submit(sample());
 const purgeTargetRef=purgeTarget.body.refNumber;
 const purgeTargetId=JSON.parse(spawnSync('php',['-r',"$d=new PDO('sqlite:'.$argv[1]);$s=$d->prepare('SELECT id FROM applications WHERE ref_number=?');$s->execute([$argv[2]]);echo json_encode($s->fetchColumn());",path.join(temp,'private','applications.sqlite'),purgeTargetRef],{encoding:'utf8'}).stdout);
 const activeBeforeArchive=(await superClient('admin/applications?search='+encodeURIComponent(purgeTargetRef))).body.stats.total;
 const badRefDel=await superClient('admin/applications/'+purgeTargetId+'/delete',{confirmRef:'WRONG-REF',reason:'Test / QA Submission',mode:'archive'});
 const badReasonDel=await superClient('admin/applications/'+purgeTargetId+'/delete',{confirmRef:purgeTargetRef,reason:'Invalid Reason',mode:'archive'});
 const archivedRes=await superClient('admin/applications/'+purgeTargetId+'/delete',{confirmRef:purgeTargetRef,reason:'Test / QA Submission',note:'QA lifecycle check',mode:'archive'});
 const activeAfterArchive=await superClient('admin/applications?search='+encodeURIComponent(purgeTargetRef));
 const archivedList=await superClient('admin/applications?archived=1&search='+encodeURIComponent(purgeTargetRef));
 const archivedPublicDl=await fetch('http://127.0.0.1:'+port+purgeTarget.body.downloadUrl);
 check('Archive confirmation validates Ref/reason, updates active KPI totals, and blocks public link',()=>{
  assert.equal(activeBeforeArchive,1);
  assert.equal(badRefDel.status,422);
  assert.equal(badReasonDel.status,422);
  assert.equal(archivedRes.status,200);
  assert.equal(activeAfterArchive.body.total,0);
  assert.equal(activeAfterArchive.body.stats.total,0);
  assert.equal(archivedList.body.total,1);
  assert.equal(archivedList.body.items[0].deleteReason,'Test / QA Submission: QA lifecycle check');
  assert.equal(archivedPublicDl.status,404);
 });

 const restoredRes=await superClient('admin/applications/'+purgeTargetId+'/restore',{});
 const activeAfterRestore=await superClient('admin/applications?search='+encodeURIComponent(purgeTargetRef));
 check('Restoring archived application returns it to active roster and KPI counts',()=>{
  assert.equal(restoredRes.status,200);
  assert.equal(activeAfterRestore.body.total,1);
  assert.equal(activeAfterRestore.body.stats.total,1);
 });

 const directPurgeNoAck=await superClient('admin/applications/'+purgeTargetId+'/delete',{confirmRef:purgeTargetRef,reason:'Duplicate Entry',mode:'purge',confirmPermanent:false});
 const directPurgeOk=await superClient('admin/applications/'+purgeTargetId+'/delete',{confirmRef:purgeTargetRef,reason:'Duplicate Entry',mode:'purge',confirmPermanent:true});
 check('Permanent purge removes DB row and files while preserving audit entry',()=>{
  assert.equal(directPurgeNoAck.status,422);
  assert.equal(directPurgeOk.status,200);
  assert.ok(!fs.existsSync(path.join(temp,'private','files',purgeTargetId)));
  const remain=JSON.parse(spawnSync('php',['-r',"$d=new PDO('sqlite:'.$argv[1]);$s=$d->prepare('SELECT COUNT(*) FROM applications WHERE id=?');$s->execute([$argv[2]]);echo $s->fetchColumn();",path.join(temp,'private','applications.sqlite'),purgeTargetId],{encoding:'utf8'}).stdout);
  assert.equal(remain,0);
 });

 const expiredApp=await submit(sample());
 const recentApp=await submit(sample());
 const expiredAppRef=expiredApp.body.refNumber;
 const recentAppRef=recentApp.body.refNumber;
 const dbSqlite=path.join(temp,'private','applications.sqlite');
 const lookupId=ref=>JSON.parse(spawnSync('php',['-r',"$d=new PDO('sqlite:'.$argv[1]);$s=$d->prepare('SELECT id FROM applications WHERE ref_number=?');$s->execute([$argv[2]]);echo json_encode($s->fetchColumn());",dbSqlite,ref],{encoding:'utf8'}).stdout);
 const expiredAppId=lookupId(expiredAppRef);
 const recentAppId=lookupId(recentAppRef);
 await superClient('admin/applications/'+expiredAppId+'/delete',{confirmRef:expiredAppRef,reason:'Test / QA Submission',mode:'archive'});
 await superClient('admin/applications/'+recentAppId+'/delete',{confirmRef:recentAppRef,reason:'Test / QA Submission',mode:'archive'});
 spawnSync('php',['-r',"$d=new PDO('sqlite:'.$argv[1]);$d->prepare('UPDATE applications SET deleted_at=? WHERE id=?')->execute([gmdate('c',time()-31*86400),$argv[2]]);$d->prepare('UPDATE applications SET deleted_at=? WHERE id=?')->execute([gmdate('c',time()-10*86400),$argv[3]]);",dbSqlite,expiredAppId,recentAppId],{encoding:'utf8'});
 const sweepCli=spawnSync('php',['scripts/purge-expired-applications.php'],{cwd:root,env:{...process.env,APP_ENV:'local',APPLICATION_PRIVATE_DIR:path.join(temp,'private')},encoding:'utf8'});
 check('30-day auto-purge permanently deletes >=30d archived records and spares newer/active ones',()=>{
  assert.equal(sweepCli.status,0,sweepCli.stderr);
  assert.match(sweepCli.stdout,/Purged 1 expired archived application/);
  assert.ok(!fs.existsSync(path.join(temp,'private','files',expiredAppId)));
  assert.ok(fs.existsSync(path.join(temp,'private','files',recentAppId)));
 });
 const purgeNoAck=await superClient('admin/applications/'+recentAppId+'/purge',{confirmRef:recentAppRef,confirmPermanent:false});
 const purgeArchivedOk=await superClient('admin/applications/'+recentAppId+'/purge',{confirmRef:recentAppRef,note:'Manual archive cleanup',confirmPermanent:true});
 check('Manual purge from archive requires confirmation and deletes remaining record and files',()=>{
  assert.equal(purgeNoAck.status,422);
  assert.equal(purgeArchivedOk.status,200);
  assert.ok(!fs.existsSync(path.join(temp,'private','files',recentAppId)));
 });

 const auditResp=await superClient('admin/audit');
 check('Audit trail records RBAC, password, archive, restore, manual purge and auto-purge events',()=>{
  assert.equal(auditResp.status,200);
  const evNames=new Set(auditResp.body.events.map(e=>e.event));
  for(const required of['user_created','user_updated','password_reset','password_changed','application_archived','application_restored','application_purged','auto_purged']){
   assert.ok(evNames.has(required),required);
  }
 });

 const stopped=new Promise(r=>server.once('exit',r));server.kill();await stopped;
 const deployment=path.join(temp,'deployment');fs.mkdirSync(deployment);
 for(const file of['includes','phpmailer','scripts','migrations','js','submit_application.php','api.php','download_application.php','apply.html'])fs.cpSync(path.join(root,file),path.join(deployment,file),{recursive:true});
 const setupEnv={...process.env,APP_ENV:'local',APPLICATION_PRIVATE_DIR:path.join(temp,'setup-private')};delete setupEnv.ADMIN_USERNAME;delete setupEnv.ADMIN_PASSWORD_HASH;
 const originalSettings='MAIL_HOST=mail.example.test\nMAIL_PASSWORD=existing-test-mail-password\nADMIN_USERNAME=\nADMIN_PASSWORD_HASH=\n';fs.writeFileSync(path.join(deployment,'.env'),originalSettings);
 const setup=spawnSync('php',['scripts/configure-local-admin.php','--local'],{cwd:deployment,env:setupEnv,encoding:'utf8'});
 const configured=fs.readFileSync(path.join(deployment,'.env'),'utf8');const newPassword=/New password \(shown only now\): ([a-f0-9]{32})/.exec(setup.stdout)?.[1];
 check('Local setup preserves mail settings and stores only a generated password hash',()=>{assert.equal(setup.status,0,setup.stderr);assert.ok(configured.includes('MAIL_PASSWORD=existing-test-mail-password'));assert.ok(newPassword);assert.ok(!configured.includes(newPassword));assert.ok(configured.includes("ADMIN_USERNAME='crewing'"));assert.ok(configured.includes('ADMIN_PASSWORD_HASH=\''));});
 const repeatSetup=spawnSync('php',['scripts/configure-local-admin.php','--local'],{cwd:deployment,env:setupEnv,encoding:'utf8'});
 check('Local setup does not rotate existing credentials',()=>{assert.equal(repeatSetup.status,0,repeatSetup.stderr);assert.equal(fs.readFileSync(path.join(deployment,'.env'),'utf8'),configured);assert.ok(!repeatSetup.stdout.includes('New password'));});
 const productionSetup=spawnSync('php',['scripts/configure-local-admin.php','--local'],{cwd:deployment,env:{...setupEnv,APP_ENV:'production'},encoding:'utf8'});
 check('Local setup refuses production configuration',()=>{assert.equal(productionSetup.status,1);assert.equal(fs.readFileSync(path.join(deployment,'.env'),'utf8'),configured);});
 // Exercise missing configuration without binding another server or touching real .env.
 const missingAdmin=spawnSync('php',['-r',"$_GET['route']='admin/login';$_SERVER['REQUEST_METHOD']='POST';require 'api.php';"],{cwd:deployment,env:{...setupEnv,ADMIN_USERNAME:'',ADMIN_PASSWORD_HASH:'',APPLICATION_PRIVATE_DIR:''},encoding:'utf8'});
 check('Unconfigured login explains setup failure before database initialization',()=>assert.match(JSON.parse(missingAdmin.stdout).error,/Staff sign-in has not been configured/));
 const missingStorage=spawnSync('php',['-r',"$_GET['route']='admin/login';$_SERVER['REQUEST_METHOD']='POST';require 'api.php';"],{cwd:deployment,env:{...setupEnv,ADMIN_USERNAME:'teststaff',ADMIN_PASSWORD_HASH:hash,APPLICATION_PRIVATE_DIR:''},encoding:'utf8'});
 check('Missing private storage has a clear staff login error',()=>assert.match(JSON.parse(missingStorage.stdout).error,/Private application storage has not been configured/));
 const configRequest=(privatePath=path.join(temp,'setup-private'))=>spawnSync('php',['-r',"$_GET['route']='admin/me';$_SERVER['REQUEST_METHOD']='GET';require 'api.php';"],{cwd:deployment,env:{...setupEnv,ADMIN_USERNAME:'teststaff',ADMIN_PASSWORD_HASH:hash,APPLICATION_PRIVATE_DIR:privatePath},encoding:'utf8'});
 function configurationCode(response,code){
   const body=JSON.parse(response.stdout);assert.equal(body.success,false);assert.equal(body.code,code);
   for(const sensitive of[temp,hash,'existing-test-mail-password','SELECT ','CREATE TABLE'])assert.ok(!response.stdout.includes(sensitive),sensitive);
   assert.ok(response.stderr.includes(code));
 }
 check('Invalid private path has a safe actionable configuration error',()=>configurationCode(configRequest('relative-private-test-marker'),'private_storage_path_invalid'));
 check('Public storage is rejected without exposing its absolute path',()=>configurationCode(configRequest(deployment),'private_storage_public'));
 const readonly=path.join(temp,'readonly-private');fs.mkdirSync(readonly,{mode:0o500});
 try{check('Read-only private storage is identified before database access',()=>configurationCode(configRequest(readonly),'private_storage_not_writable'));}finally{fs.chmodSync(readonly,0o700);}
 const sessions=path.join(temp,'setup-private','sessions');fs.chmodSync(sessions,0o500);
 try{check('Read-only private sessions have a safe configuration error',()=>configurationCode(configRequest(),'private_subdirectory_not_writable'));}finally{fs.chmodSync(sessions,0o700);}
 const migration=path.join(deployment,'migrations','001_applications.sql');const migrationSql=fs.readFileSync(migration);
 fs.unlinkSync(migration);
 try{check('Missing deployment migration is identified safely',()=>configurationCode(configRequest(),'database_migration_missing'));}finally{fs.writeFileSync(migration,migrationSql);}
 const setupDb=path.join(temp,'setup-private','applications.sqlite');fs.chmodSync(setupDb,0o000);
 try{check('Unreadable database is identified without exposing PDO details',()=>configurationCode(configRequest(),'database_open_failed'));}finally{fs.chmodSync(setupDb,0o600);}
 fs.writeFileSync(migration,'INVALID SQL synthetic-private-marker');
 try{check('Database initialization failure exposes no SQL or private values',()=>{const response=configRequest();configurationCode(response,'database_initialize_failed');assert.ok(!response.stdout.includes('synthetic-private-marker'));});}finally{fs.writeFileSync(migration,migrationSql);}
 await start(deployment);const failureKey=crypto.randomUUID();const failed=await submit(basic,failureKey);check('Missing template is a failure, never a success',()=>{assert.equal(failed.status,503);assert.equal(failed.body.success,false);});
 const dbPath=path.join(temp,'private','applications.sqlite');
 const query=sql=>spawnSync('php',['-r',"$d=new PDO('sqlite:'.$argv[1]);echo json_encode($d->query($argv[2])->fetchAll(PDO::FETCH_ASSOC));",dbPath,sql],{encoding:'utf8'}).stdout;
 check('Generation failure has a recoverable failed record and no files',()=>{const rows=JSON.parse(query("SELECT id,status,cv_path,docx_path FROM applications WHERE status='failed'"));assert.equal(rows.length,1);assert.equal(rows[0].cv_path,null);assert.equal(rows[0].docx_path,null);assert.ok(!fs.existsSync(path.join(temp,'private','files',rows[0].id)));});
 fs.copyFileSync(path.join(root,schema.template),path.join(deployment,schema.template));const recovered=await submit(basic,failureKey);check('Same-key retry recovers failed generation',()=>assert.equal(recovered.status,200,JSON.stringify(recovered.body)));
 const countBeforeStorageFailure=JSON.parse(query('SELECT COUNT(*) AS total FROM applications'))[0].total;
 fs.chmodSync(path.join(temp,'private','files'),0o500);const storageFail=await submit(basic);fs.chmodSync(path.join(temp,'private','files'),0o700);check('Storage failure reports failure before creating an application',()=>{assert.equal(storageFail.status,503);assert.equal(JSON.parse(query('SELECT COUNT(*) AS total FROM applications'))[0].total,countBeforeStorageFailure);});
 fs.chmodSync(dbPath,0o000);const dbFail=await submit(basic);fs.chmodSync(dbPath,0o600);check('Database failure reports service error, never success',()=>assert.equal(dbFail.status,503));
 // Model an interrupted reservation explicitly; storage preflight now fails before a row is created.
 const abandoned=crypto.randomBytes(16).toString('hex');
 const reserve=spawnSync('php',['-r',"$d=new PDO('sqlite:'.$argv[1]);$s=$d->prepare(\"INSERT INTO applications(id,ref_number,full_name,position_applied,email,phone,indos_number,status,schema_version,data_json,idempotency_hash,payload_hash,submitted_at,updated_at) SELECT ?,?,full_name,position_applied,email,phone,indos_number,'processing',schema_version,data_json,?,payload_hash,'2000-01-01','2000-01-01' FROM applications LIMIT 1\");$s->execute([$argv[2],$argv[3],$argv[4]]);",dbPath,abandoned,'SS-APP-2026-'+crypto.randomBytes(6).toString('hex').toUpperCase(),crypto.randomBytes(32).toString('hex')],{encoding:'utf8'});assert.equal(reserve.status,0,reserve.stderr);
 const recovery=spawnSync('php',['scripts/recover-applications.php'],{cwd:deployment,env:{...process.env,APPLICATION_PRIVATE_DIR:path.join(temp,'private')},encoding:'utf8'});check('Recovery command resolves abandoned processing',()=>{assert.equal(recovery.status,0,recovery.stderr);assert.equal(JSON.parse(query("SELECT status FROM applications WHERE id='"+abandoned+"'"))[0].status,'failed');});
 check('Audit history records completion and failures without applicant payload',()=>{const events=JSON.parse(query('SELECT event FROM application_audit')).map(r=>r.event);assert.ok(events.includes('submitted'));assert.ok(events.includes('generation_or_storage_failed'));assert.ok(events.includes('abandoned_processing_recovered'));});
 console.log('\n'+passes+' checks passed. QA documents: test-output/. Runtime data: '+temp);
}
(async()=>{const z=await Zip.loadAsync(fs.readFileSync(path.join(root,schema.template)));fs.writeFileSync('/tmp/seaandseas-original.xml',await z.file('word/document.xml').async('string'));try{await main();}finally{server?.kill();}})().catch(e=>{console.error(e);console.error('PHP logs:',path.join(temp,'server.log'));process.exitCode=1;});
