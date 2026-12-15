<?php
declare(strict_types=1);
const APP_WORD_NS='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
function app_children_ns(DOMNode $node,string $ns,string $name): array {
    return array_values(array_filter(iterator_to_array($node->childNodes),fn($n)=>$n->namespaceURI===$ns && $n->localName===$name));
}
function app_children(DOMNode $node,string $name): array {
    return app_children_ns($node,APP_WORD_NS,$name);
}
function app_doc_text(DOMNode $node): string {
    $out='';foreach($node->ownerDocument->getElementsByTagNameNS(APP_WORD_NS,'t') as $t){
        for($p=$t;$p;$p=$p->parentNode)if($p===$node){$out.=$t->textContent;break;}
    }return $out;
}
function app_write_text(DOMNode $container,string $text): void {
    $doc=$container->ownerDocument;
    $paragraph=$container->localName==='p'?$container:(app_children($container,'p')[0]??null);
    if(!$paragraph)throw new RuntimeException('Template paragraph missing.');
    $pPr=app_children($paragraph,'pPr')[0]??null;$pPrRPr=$pPr?(app_children($pPr,'rPr')[0]??null):null;
    $run=app_children($paragraph,'r')[0]??null;$runRPr=$run?(app_children($run,'rPr')[0]??null):null;
    $properties=($runRPr?:$pPrRPr)?->cloneNode(true);
    if(!$properties)$properties=$doc->createElementNS(APP_WORD_NS,'w:rPr');
    if($pPrRPr){
        if(!app_children($properties,'rFonts')&&($f=app_children($pPrRPr,'rFonts')[0]??null))$properties->appendChild($f->cloneNode(true));
        if(!app_children($properties,'sz')&&($s=app_children($pPrRPr,'sz')[0]??null))$properties->appendChild($s->cloneNode(true));
    }
    if($container->localName==='tc'){
        if(!app_children($properties,'rFonts')){
            $rf=$doc->createElementNS(APP_WORD_NS,'w:rFonts');$rf->setAttributeNS(APP_WORD_NS,'w:ascii','Arial Narrow');$rf->setAttributeNS(APP_WORD_NS,'w:hAnsi','Arial Narrow');$properties->appendChild($rf);
        }
        if(!app_children($properties,'sz')){
            $sz=$doc->createElementNS(APP_WORD_NS,'w:sz');$sz->setAttributeNS(APP_WORD_NS,'w:val','18');$properties->appendChild($sz);
        }
    }
    foreach(iterator_to_array($paragraph->childNodes)as$child)if($child->localName!=='pPr')$paragraph->removeChild($child);
    if($container->localName==='tc')foreach(array_slice(app_children($container,'p'),1)as$p)$container->removeChild($p);
    $r=$doc->createElementNS(APP_WORD_NS,'w:r');if($properties)$r->appendChild($properties);
    $t=$doc->createElementNS(APP_WORD_NS,'w:t');$t->setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');$t->appendChild($doc->createTextNode($text));$r->appendChild($t);$paragraph->appendChild($r);
    // Preserve template exact row heights and flow to keep document pagination compact.
}
function app_format_date(string $v): string {return $v!==''?(new DateTimeImmutable($v))->format('d-M-Y'):'';}
function app_insert_page_break(DOMDocument $doc,DOMNode $body,DOMNode $before): void {
    $p=$doc->createElementNS(APP_WORD_NS,'w:p');
    $r=$doc->createElementNS(APP_WORD_NS,'w:r');
    $br=$doc->createElementNS(APP_WORD_NS,'w:br');
    $br->setAttributeNS(APP_WORD_NS,'w:type','page');
    $r->appendChild($br);$p->appendChild($r);
    $body->insertBefore($p,$before);
}
function app_compact_spacer(DOMDocument $doc,DOMNode $p): void {
    if($p->nodeType!==XML_ELEMENT_NODE||$p->localName!=='p'||trim($p->textContent)!=='')return;
    $pPr=app_children($p,'pPr')[0]??$doc->createElementNS(APP_WORD_NS,'w:pPr');
    if(!$pPr->parentNode)$p->insertBefore($pPr,$p->firstChild);
    $sp=app_children($pPr,'spacing')[0]??$doc->createElementNS(APP_WORD_NS,'w:spacing');
    $sp->setAttributeNS(APP_WORD_NS,'w:before','0');$sp->setAttributeNS(APP_WORD_NS,'w:after','0');
    $sp->setAttributeNS(APP_WORD_NS,'w:line','100');$sp->setAttributeNS(APP_WORD_NS,'w:lineRule','exact');
    if(!$sp->parentNode)$pPr->appendChild($sp);
}
function app_compact_table_rows(DOMDocument $doc,DOMNode $table,callable $heightForRow,int $padTB=15,int $line=210): void {
    foreach(app_children($table,'tr')as$ri=>$row){
        $trPr=app_children($row,'trPr')[0]??$doc->createElementNS(APP_WORD_NS,'w:trPr');
        if(!$trPr->parentNode)$row->insertBefore($trPr,$row->firstChild);
        $trH=app_children($trPr,'trHeight')[0]??$doc->createElementNS(APP_WORD_NS,'w:trHeight');
        if(!$trH->parentNode)$trPr->appendChild($trH);
        $trH->setAttributeNS(APP_WORD_NS,'w:val',(string)$heightForRow($ri));
        $trH->setAttributeNS(APP_WORD_NS,'w:hRule','atLeast');
        foreach(app_children($row,'tc')as$tc){
            $tcPr=app_children($tc,'tcPr')[0]??$doc->createElementNS(APP_WORD_NS,'w:tcPr');
            if(!$tcPr->parentNode)$tc->insertBefore($tcPr,$tc->firstChild);
            $va=app_children($tcPr,'vAlign')[0]??$doc->createElementNS(APP_WORD_NS,'w:vAlign');
            $va->setAttributeNS(APP_WORD_NS,'w:val','center');
            if(!$va->parentNode)$tcPr->appendChild($va);
            $tcMar=app_children($tcPr,'tcMar')[0]??$doc->createElementNS(APP_WORD_NS,'w:tcMar');
            if(!$tcMar->parentNode)$tcPr->appendChild($tcMar);
            foreach(['top'=>$padTB,'bottom'=>$padTB,'left'=>40,'right'=>40]as$side=>$val){
                $m=app_children($tcMar,$side)[0]??$doc->createElementNS(APP_WORD_NS,'w:'.$side);
                $m->setAttributeNS(APP_WORD_NS,'w:w',(string)$val);$m->setAttributeNS(APP_WORD_NS,'w:type','dxa');
                if(!$m->parentNode)$tcMar->appendChild($m);
            }
            foreach(app_children($tc,'p')as$p){
                $pPr=app_children($p,'pPr')[0]??$doc->createElementNS(APP_WORD_NS,'w:pPr');
                if(!$pPr->parentNode)$p->insertBefore($pPr,$p->firstChild);
                $sp=app_children($pPr,'spacing')[0]??$doc->createElementNS(APP_WORD_NS,'w:spacing');
                $sp->setAttributeNS(APP_WORD_NS,'w:before','0');$sp->setAttributeNS(APP_WORD_NS,'w:after','0');
                $sp->setAttributeNS(APP_WORD_NS,'w:line',(string)$line);$sp->setAttributeNS(APP_WORD_NS,'w:lineRule','auto');
                if(!$sp->parentNode)$pPr->appendChild($sp);
            }
        }
    }
}
function app_fill_slots(DOMNode $paragraph,array $values): void {
    $slot=0;
    foreach($paragraph->getElementsByTagNameNS(APP_WORD_NS,'t')as$t){
        $t->textContent=preg_replace_callback('/_{3,}/',function()use(&$slot,$values){if(!isset($values[$slot]))throw new RuntimeException('Unexpected paragraph slot.');return $values[$slot++];},$t->textContent);
    }
    if($slot!==count($values))throw new RuntimeException('Missing paragraph slots.');
}
function app_generate_docx(array $data,string $ref,string $output,?string $photoPath=null,?string $signaturePath=null): void {
    $schema=app_schema();$template=__DIR__.'/../'.$schema['template'];
    if(!is_file($template)||!hash_equals($schema['sha256'],hash_file('sha256',$template)))throw new RuntimeException('Template fingerprint mismatch. Inspect the mapping before replacement.');
    if(!copy($template,$output))throw new RuntimeException('Cannot stage document.');
    $zip=new ZipArchive();if($zip->open($output)!==true)throw new RuntimeException('Cannot open template archive.');
    try {
        $xml=$zip->getFromName('word/document.xml');$doc=new DOMDocument();
        if(!$doc->loadXML($xml,LIBXML_NONET)||$doc->doctype)throw new RuntimeException('Invalid template XML.');
        $relsDoc=null;
        if(($photoPath&&is_file($photoPath))||($signaturePath&&is_file($signaturePath))){
            $relsXml=$zip->getFromName('word/_rels/document.xml.rels');
            $relsDoc=new DOMDocument();$relsDoc->loadXML($relsXml);
        }
        $tables=iterator_to_array($doc->getElementsByTagNameNS(APP_WORD_NS,'tbl'));
        if(count($tables)!==12)throw new RuntimeException('Unexpected template tables.');
        $matrix=[];foreach($tables as$t)$matrix[]=array_map(fn($r)=>app_children($r,'tc'),app_children($t,'tr'));
        // This table has one consistent column layout, including appended certificates.
        // Repeat its title and column labels when additional rows span another page.
        foreach(array_slice(app_children($tables[6],'tr'),0,2)as$header){
            $pr=app_children($header,'trPr')[0]??$doc->createElementNS(APP_WORD_NS,'w:trPr');
            if(!$pr->parentNode)$header->insertBefore($pr,$header->firstChild);
            if(!app_children($pr,'tblHeader'))$pr->appendChild($doc->createElementNS(APP_WORD_NS,'w:tblHeader'));
        }
        // The supplied U.S. visa cells are vertical-merge continuations, which Word hides.
        // Split only these four data/header cells so the mapped values are visible.
        foreach([3,4]as$r)for($c=0;$c<4;$c++)foreach(iterator_to_array($matrix[3][$r][$c]->getElementsByTagNameNS(APP_WORD_NS,'vMerge'))as$merge)$merge->parentNode->removeChild($merge);
        foreach([1=>'Date of Issue',2=>'Place of Issue',3=>'Date of Expiry']as$c=>$label)app_write_text($matrix[3][3][$c],$label);
        $body=$doc->getElementsByTagNameNS(APP_WORD_NS,'body')->item(0);
        // Page 1: Remove empty spacer paragraphs before Table 0 and align applicant photo box
        $photoP=null;
        $photoExtAdded=null;
        for($c=$body->firstChild;$c&&$c!==$tables[0];$c=$next){
            $next=$c->nextSibling;
            if($c->nodeType===XML_ELEMENT_NODE&&$c->localName==='p'){
                $hasDraw=$c->getElementsByTagNameNS(APP_WORD_NS,'drawing')->length>0||$c->getElementsByTagNameNS('urn:schemas-microsoft-com:vml','rect')->length>0;
                if($hasDraw)$photoP=$c;
                else if(trim($c->textContent)==='')$body->removeChild($c);
            }
        }
        if($photoP){
            $wpNs='http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing';
            $wpsNs='http://schemas.microsoft.com/office/word/2010/wordprocessingShape';
            $relsNs='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
            foreach($photoP->getElementsByTagNameNS($wpNs,'positionV')as$pv){
                foreach(app_children_ns($pv,$wpNs,'posOffset')as$po)$po->textContent='0';
            }
            foreach($photoP->getElementsByTagNameNS('urn:schemas-microsoft-com:vml','rect')as$rect){
                $s=$rect->getAttribute('style');
                $rect->setAttribute('style',preg_replace('/margin-top:[^;]+;/','margin-top:0pt;',$s));
            }
            foreach($photoP->getElementsByTagNameNS(APP_WORD_NS,'r')as$r){
                foreach(app_children($r,'tab')as$tb)$tb->parentNode->removeChild($tb);
            }
            $pPr=app_children($photoP,'pPr')[0]??null;
            if($pPr){
                $sp=app_children($pPr,'spacing')[0]??$doc->createElementNS(APP_WORD_NS,'w:spacing');
                $sp->setAttributeNS(APP_WORD_NS,'w:before','0');$sp->setAttributeNS(APP_WORD_NS,'w:after','0');
                $sp->setAttributeNS(APP_WORD_NS,'w:line','100');$sp->setAttributeNS(APP_WORD_NS,'w:lineRule','exact');
                if(!$sp->parentNode)$pPr->appendChild($sp);
            }
            if($photoPath&&is_file($photoPath)&&$relsDoc){
                $pExt=strtolower(pathinfo($photoPath,PATHINFO_EXTENSION));
                if(!in_array($pExt,['jpg','jpeg','png','webp'],true))$pExt='jpg';
                $photoExtAdded=$pExt;
                $photoTarget='media/applicant_photo.'.$pExt;
                $zip->addFromString('word/'.$photoTarget,file_get_contents($photoPath));
                $rPhoto=$relsDoc->createElement('Relationship');
                $rPhoto->setAttribute('Id','rIdPhoto');
                $rPhoto->setAttribute('Type','http://schemas.openxmlformats.org/officeDocument/2006/relationships/image');
                $rPhoto->setAttribute('Target',$photoTarget);
                $relsDoc->documentElement->appendChild($rPhoto);
                // Zero textbox internal insets so the inline photo fits the box without clipping
                foreach($photoP->getElementsByTagNameNS($wpsNs,'bodyPr')as$bodyPr){
                    foreach(['lIns','rIns','tIns','bIns']as$ins)$bodyPr->setAttribute($ins,'0');
                }
                foreach($photoP->getElementsByTagName('txbxContent')as$tb){
                    $pList=app_children($tb,'p');$tbP=$pList[0]??null;
                    if(!$tbP){$tbP=$doc->createElementNS(APP_WORD_NS,'w:p');$tb->appendChild($tbP);}
                    foreach(iterator_to_array($tbP->childNodes)as$ch)if($ch->localName!=='pPr')$tbP->removeChild($ch);
                    $frag=$doc->createDocumentFragment();
                    $frag->appendXML('<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="1169670" cy="1286510"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:docPr id="101" name="Applicant Photo"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="101" name="Applicant Photo"/><pic:cNvPicPr><a:picLocks noChangeAspect="1"/></pic:cNvPicPr></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdPhoto"/><pic:stretch><a:fillRect/></pic:stretch></pic:blipFill><pic:spPr bwMode="auto"><a:xfrm><a:off x="0" y="0"/><a:ext cx="1169670" cy="1286510"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>');
                    $tbP->appendChild($frag);
                }
                // Update mc:Fallback image reference from blank rId6 placeholder to rIdPhoto
                foreach($photoP->getElementsByTagNameNS('http://schemas.openxmlformats.org/markup-compatibility/2006','Fallback')as$fb){
                    foreach($fb->getElementsByTagNameNS('http://schemas.openxmlformats.org/drawingml/2006/main','blip')as$blip){
                        $blip->setAttributeNS($relsNs,'r:embed','rIdPhoto');
                    }
                    foreach($fb->getElementsByTagNameNS($wpNs,'docPr')as$docPr)$docPr->setAttribute('name','Applicant Photo');
                }
            }
        }
        $between01=[];
        for($c=$tables[0]->nextSibling;$c&&$c!==$tables[1];$c=$c->nextSibling){
            if($c->nodeType===XML_ELEMENT_NODE&&$c->localName==='p'&&trim($c->textContent)==='')$between01[]=$c;
        }
        foreach(array_slice($between01,1)as$p)$body->removeChild($p);
        if(isset($between01[0]))app_compact_spacer($doc,$between01[0]);
        // Page 1: Tables 0 & 1. Place a clean page break between Table 1 and Table 2.
        for($n=$tables[1]->nextSibling;$n&&$n!==$tables[2];$n=$next){$next=$n->nextSibling;$body->removeChild($n);}
        app_insert_page_break($doc,$body,$tables[2]);
        for($n=$tables[2]->nextSibling;$n&&$n!==$tables[4];$n=$next){
            $next=$n->nextSibling;
            if($n->nodeType===XML_ELEMENT_NODE&&$n->localName==='p'&&trim($n->textContent)==='')app_compact_spacer($doc,$n);
        }
        // Page 2: Tables 2, 3, 4. Tighten vertical row heights and cell padding so Section 3 (DNS/HND/TME) never spills an orphaned row onto Page 3.
        app_compact_table_rows($doc,$tables[2],fn(int $ri)=>match($ri){5=>340,6=>360,11=>230,default=>210},8,185);
        app_compact_table_rows($doc,$tables[3],fn(int $ri)=>$ri===0?260:215,8,185);
        app_compact_table_rows($doc,$tables[4],fn(int $ri)=>$ri===0?260:(in_array($ri,[3,4,5,8,11,12,13],true)?240:210),8,185);
        // Place a clean page break between Table 4 and Table 5.
        for($n=$tables[4]->nextSibling;$n&&$n!==$tables[5];$n=$next){$next=$n->nextSibling;$body->removeChild($n);}
        app_insert_page_break($doc,$body,$tables[5]);
        // Pages 3 & 4: Table 5. Clean up spacer paragraphs between Table 5 and Table 6 and place page break so Table 6 starts directly on Page 5.
        for($n=$tables[5]->nextSibling;$n&&$n!==$tables[6];$n=$next){$next=$n->nextSibling;$body->removeChild($n);}
        app_insert_page_break($doc,$body,$tables[6]);
        // The original floating landscape table starts under the header logo.
        // Unfloat Table 7 and strip all page breaks between Table 6 and Table 7 because nextPage sectPr already breaks to Page 6.
        foreach(iterator_to_array($tables[7]->getElementsByTagNameNS(APP_WORD_NS,'tblpPr'))as$p)$p->parentNode->removeChild($p);
        for($node=$tables[7]->previousSibling;$node&&$node!==$tables[6];$node=$node->previousSibling){
            if($node->localName==='p'){
                foreach(iterator_to_array($node->getElementsByTagNameNS(APP_WORD_NS,'br'))as$br)if($br->getAttributeNS(APP_WORD_NS,'type')==='page')$br->parentNode->removeChild($br);
            }
        }
        // Clean spacer paragraphs between Table 7 (Landscape) -> Table 8 -> Table 9 to prevent empty spillover pages.
        for($n=$tables[7]->nextSibling;$n&&$n!==$tables[8];$n=$next){
            $next=$n->nextSibling;
            if($n->nodeType===XML_ELEMENT_NODE&&$n->localName==='p'){
                if($n->getElementsByTagNameNS(APP_WORD_NS,'sectPr')->length>0)app_compact_spacer($doc,$n);
                else if(trim($n->textContent)==='')$body->removeChild($n);
            }
        }
        $seenT89=false;
        for($n=$tables[8]->nextSibling;$n&&$n!==$tables[9];$n=$next){
            $next=$n->nextSibling;
            if($n->nodeType===XML_ELEMENT_NODE&&$n->localName==='p'&&trim($n->textContent)===''){
                if($seenT89)$body->removeChild($n);
                else{app_compact_spacer($doc,$n);$seenT89=true;}
            }
        }
        $t7ColWidths=[520,1920,1480,660,1380,980,1040,1620,780,1040,1080,1080,840,1780];
        $t7TblPr=app_children($tables[7],'tblPr')[0]??null;
        if($t7TblPr){
            $t7TblW=app_children($t7TblPr,'tblW')[0]??null;
            if($t7TblW){$t7TblW->setAttributeNS(APP_WORD_NS,'w:w','16200');$t7TblW->setAttributeNS(APP_WORD_NS,'w:type','dxa');}
        }
        $t7Grid=app_children($tables[7],'tblGrid')[0]??null;
        if($t7Grid){
            $gridCols=app_children($t7Grid,'gridCol');
            foreach($t7ColWidths as$cIdx=>$wVal){
                if(isset($gridCols[$cIdx]))$gridCols[$cIdx]->setAttributeNS(APP_WORD_NS,'w:w',(string)$wVal);
            }
            foreach(app_children($t7Grid,'tblGridChange')as$gc)$gc->parentNode->removeChild($gc);
        }
        $t7Headers=[
            ['S.No.'],
            ['Name of','Owners / Manager'],
            ['Name of','Vessel'],
            ['Built','Year'],
            ['Type'],
            ['GRT'],
            ['DWT'],
            ['Engine','Type'],
            ['BHP'],
            ['Rank'],
            ['From'],
            ['To'],
            ['Total','MM/DD'],
            ['Reason for','S/Off']
        ];
        foreach(app_children($tables[7],'tr')as$rIdx=>$row){
            $trPr=app_children($row,'trPr')[0]??$doc->createElementNS(APP_WORD_NS,'w:trPr');
            if(!$trPr->parentNode)$row->insertBefore($trPr,$row->firstChild);
            $cs=app_children($trPr,'cantSplit')[0]??$doc->createElementNS(APP_WORD_NS,'w:cantSplit');
            $cs->removeAttributeNS(APP_WORD_NS,'val');
            if(!$cs->parentNode)$trPr->appendChild($cs);
            if($rIdx<=2){
                $th=app_children($trPr,'tblHeader')[0]??$doc->createElementNS(APP_WORD_NS,'w:tblHeader');
                $th->removeAttributeNS(APP_WORD_NS,'val');
                if(!$th->parentNode)$trPr->appendChild($th);
            }
            if($rIdx<2){
                foreach(app_children($row,'tc')as$tc){
                    $tcPr=app_children($tc,'tcPr')[0]??$doc->createElementNS(APP_WORD_NS,'w:tcPr');
                    if(!$tcPr->parentNode)$tc->insertBefore($tcPr,$tc->firstChild);
                    $tcW=app_children($tcPr,'tcW')[0]??$doc->createElementNS(APP_WORD_NS,'w:tcW');
                    $tcW->setAttributeNS(APP_WORD_NS,'w:w','16200');$tcW->setAttributeNS(APP_WORD_NS,'w:type','dxa');
                    if(!$tcW->parentNode)$tcPr->appendChild($tcW);
                }
                continue;
            }
            $trH=app_children($trPr,'trHeight')[0]??$doc->createElementNS(APP_WORD_NS,'w:trHeight');
            if(!$trH->parentNode)$trPr->appendChild($trH);
            if($rIdx===2){
                $trH->setAttributeNS(APP_WORD_NS,'w:val','760');
                $trH->setAttributeNS(APP_WORD_NS,'w:hRule','atLeast');
                $cells=app_children($row,'tc');
                foreach($cells as$cIdx=>$tc){
                    $tcPr=app_children($tc,'tcPr')[0]??$doc->createElementNS(APP_WORD_NS,'w:tcPr');
                    if(!$tcPr->parentNode)$tc->insertBefore($tcPr,$tc->firstChild);
                    $tcW=app_children($tcPr,'tcW')[0]??$doc->createElementNS(APP_WORD_NS,'w:tcW');
                    $tcW->setAttributeNS(APP_WORD_NS,'w:w',(string)$t7ColWidths[$cIdx]);
                    $tcW->setAttributeNS(APP_WORD_NS,'w:type','dxa');
                    if(!$tcW->parentNode)$tcPr->appendChild($tcW);
                    $va=app_children($tcPr,'vAlign')[0]??$doc->createElementNS(APP_WORD_NS,'w:vAlign');
                    $va->setAttributeNS(APP_WORD_NS,'w:val','center');
                    if(!$va->parentNode)$tcPr->appendChild($va);
                    $tcMar=app_children($tcPr,'tcMar')[0]??$doc->createElementNS(APP_WORD_NS,'w:tcMar');
                    if(!$tcMar->parentNode)$tcPr->appendChild($tcMar);
                    foreach(['top'=>'35','bottom'=>'35','left'=>'20','right'=>'20']as$side=>$val){
                        $m=app_children($tcMar,$side)[0]??$doc->createElementNS(APP_WORD_NS,'w:'.$side);
                        $m->setAttributeNS(APP_WORD_NS,'w:w',$val);
                        $m->setAttributeNS(APP_WORD_NS,'w:type','dxa');
                        if(!$m->parentNode)$tcMar->appendChild($m);
                    }
                    while($tc->lastChild&&$tc->lastChild!==$tcPr)$tc->removeChild($tc->lastChild);
                    $p=$doc->createElementNS(APP_WORD_NS,'w:p');
                    $pPr=$doc->createElementNS(APP_WORD_NS,'w:pPr');
                    $jc=$doc->createElementNS(APP_WORD_NS,'w:jc');$jc->setAttributeNS(APP_WORD_NS,'w:val','center');$pPr->appendChild($jc);
                    $sp=$doc->createElementNS(APP_WORD_NS,'w:spacing');$sp->setAttributeNS(APP_WORD_NS,'w:before','0');$sp->setAttributeNS(APP_WORD_NS,'w:after','0');$sp->setAttributeNS(APP_WORD_NS,'w:line','210');$sp->setAttributeNS(APP_WORD_NS,'w:lineRule','auto');$pPr->appendChild($sp);
                    $p->appendChild($pPr);
                    $lines=$t7Headers[$cIdx]??[''];
                    foreach($lines as$lIdx=>$lineText){
                        $r=$doc->createElementNS(APP_WORD_NS,'w:r');
                        $rPr=$doc->createElementNS(APP_WORD_NS,'w:rPr');
                        $rf=$doc->createElementNS(APP_WORD_NS,'w:rFonts');$rf->setAttributeNS(APP_WORD_NS,'w:ascii','Arial Narrow');$rf->setAttributeNS(APP_WORD_NS,'w:hAnsi','Arial Narrow');$rPr->appendChild($rf);
                        $b=$doc->createElementNS(APP_WORD_NS,'w:b');$rPr->appendChild($b);
                        $sz=$doc->createElementNS(APP_WORD_NS,'w:sz');$sz->setAttributeNS(APP_WORD_NS,'w:val','16');$rPr->appendChild($sz);
                        $szCs=$doc->createElementNS(APP_WORD_NS,'w:szCs');$szCs->setAttributeNS(APP_WORD_NS,'w:val','16');$rPr->appendChild($szCs);
                        $r->appendChild($rPr);
                        if($lIdx>0){$br=$doc->createElementNS(APP_WORD_NS,'w:br');$r->appendChild($br);}
                        $t=$doc->createElementNS(APP_WORD_NS,'w:t');$t->textContent=$lineText;
                        if(str_starts_with($lineText,' ')||str_ends_with($lineText,' '))$t->setAttributeNS('http://www.w3.org/XML/1998/namespace','xml:space','preserve');
                        $r->appendChild($t);
                        $p->appendChild($r);
                    }
                    $tc->appendChild($p);
                }
            }else{
                $trH->setAttributeNS(APP_WORD_NS,'w:val','340');
                $trH->setAttributeNS(APP_WORD_NS,'w:hRule','atLeast');
                $cells=app_children($row,'tc');
                foreach($cells as$cIdx=>$tc){
                    $tcPr=app_children($tc,'tcPr')[0]??$doc->createElementNS(APP_WORD_NS,'w:tcPr');
                    if(!$tcPr->parentNode)$tc->insertBefore($tcPr,$tc->firstChild);
                    if(isset($t7ColWidths[$cIdx])){
                        $tcW=app_children($tcPr,'tcW')[0]??$doc->createElementNS(APP_WORD_NS,'w:tcW');
                        $tcW->setAttributeNS(APP_WORD_NS,'w:w',(string)$t7ColWidths[$cIdx]);
                        $tcW->setAttributeNS(APP_WORD_NS,'w:type','dxa');
                        if(!$tcW->parentNode)$tcPr->appendChild($tcW);
                    }
                    $va=app_children($tcPr,'vAlign')[0]??$doc->createElementNS(APP_WORD_NS,'w:vAlign');
                    $va->setAttributeNS(APP_WORD_NS,'w:val','center');
                    if(!$va->parentNode)$tcPr->appendChild($va);
                    $tcMar=app_children($tcPr,'tcMar')[0]??$doc->createElementNS(APP_WORD_NS,'w:tcMar');
                    if(!$tcMar->parentNode)$tcPr->appendChild($tcMar);
                    foreach(['top'=>'35','bottom'=>'35','left'=>'20','right'=>'20']as$side=>$val){
                        $m=app_children($tcMar,$side)[0]??$doc->createElementNS(APP_WORD_NS,'w:'.$side);
                        $m->setAttributeNS(APP_WORD_NS,'w:w',$val);
                        $m->setAttributeNS(APP_WORD_NS,'w:type','dxa');
                        if(!$m->parentNode)$tcMar->appendChild($m);
                    }
                    foreach(app_children($tc,'p')as$p){
                        $pPr=app_children($p,'pPr')[0]??$doc->createElementNS(APP_WORD_NS,'w:pPr');
                        if(!$pPr->parentNode)$p->insertBefore($pPr,$p->firstChild);
                        $sp=app_children($pPr,'spacing')[0]??$doc->createElementNS(APP_WORD_NS,'w:spacing');
                        $sp->setAttributeNS(APP_WORD_NS,'w:before','0');$sp->setAttributeNS(APP_WORD_NS,'w:after','0');
                        $sp->setAttributeNS(APP_WORD_NS,'w:line','200');$sp->setAttributeNS(APP_WORD_NS,'w:lineRule','auto');
                        if(!$sp->parentNode)$pPr->appendChild($sp);
                    }
                }
            }
        }
        foreach($doc->getElementsByTagNameNS(APP_WORD_NS,'sectPr')as$i=>$section){
            $size=app_children($section,'pgSz')[0]??null;
            $margin=app_children($section,'pgMar')[0]??null;
            if(!$margin)continue;
            if($size?->getAttributeNS(APP_WORD_NS,'orient')==='landscape'){
                $margin->setAttributeNS(APP_WORD_NS,'w:top','360');$margin->setAttributeNS(APP_WORD_NS,'w:bottom','284');
                $margin->setAttributeNS(APP_WORD_NS,'w:header','360');$margin->setAttributeNS(APP_WORD_NS,'w:footer','289');
            } else if($i===0){
                $margin->setAttributeNS(APP_WORD_NS,'w:top','360');$margin->setAttributeNS(APP_WORD_NS,'w:bottom','360');
                $margin->setAttributeNS(APP_WORD_NS,'w:header','360');$margin->setAttributeNS(APP_WORD_NS,'w:footer','200');
            } else {
                // Keep compact header clearance on Pages 7 & 8 so Section 2 fits in 2 pages cleanly
                $margin->setAttributeNS(APP_WORD_NS,'w:top','360');$margin->setAttributeNS(APP_WORD_NS,'w:bottom','180');
                $margin->setAttributeNS(APP_WORD_NS,'w:header','360');$margin->setAttributeNS(APP_WORD_NS,'w:footer','288');
            }
        }
        $values=[];
        foreach($schema['fields']as$key=>$spec)if(isset($spec['cell'])){
            [$t,$r,$c]=$spec['cell'];if(!isset($matrix[$t][$r][$c]))throw new RuntimeException('Missing mapped cell: '.$key);
            $locator="$t:$r:$c";$v=$data[$key]??'';if($spec['type']==='date')$v=app_format_date($v);
            if(!empty($spec['append'])){if($v!=='')$values[$locator]=trim(($values[$locator]??'').'; '.$v,'; ');}
            else $values[$locator]=($spec['prefix']??'').$v;
        }
        foreach($values as$location=>$v){[$t,$r,$c]=array_map('intval',explode(':',$location));app_write_text($matrix[$t][$r][$c],$v);}
        // Original mappings are resolved before any row insertion shifts indices.
        foreach($schema['repeats']as$group=>$spec){
            $entries=$data[$spec['key']]??[];
            if(count($entries)>$spec['max'])throw new RuntimeException('Too many repeated records.');
            if($group==='certificates')foreach($schema['derivedCertificateRows']as$record){
                $recordValues=array_map(fn($key)=>$data[$key]??'', $record['fields']);
                if(count(array_filter($recordValues,fn($value)=>$value!==''))===0)continue;
                // Each certificate keeps its own blank cells so sparse dates retain their association.
                $entries[]=array_combine($spec['fields'],[$record['label'],...$recordValues]);
            }
            $table=$tables[$spec['table']];$rows=app_children($table,'tr');
            $sample=$rows[$spec['capacity']?$spec['start']+$spec['capacity']-1:$spec['start']-1];
            $anchor=$rows[$spec['start']+$spec['capacity']]??null;
            for($i=0;$i<max($spec['capacity'],count($entries));$i++){
                if($i<$spec['capacity'])$row=$rows[$spec['start']+$i];else{
                    $row=$sample->cloneNode(true);
                    foreach($row->getElementsByTagNameNS(APP_WORD_NS,'p')as$p)if($p->hasAttributeNS('http://schemas.microsoft.com/office/word/2010/wordml','paraId'))$p->setAttributeNS('http://schemas.microsoft.com/office/word/2010/wordml','w14:paraId',strtoupper(bin2hex(random_bytes(4))));
                    $table->insertBefore($row,$anchor);
                }
                $cells=app_children($row,'tc');
                foreach($spec['fields']as$c=>$key){$v=$entries[$i][$key]??'';if(preg_match('/_(doi|doe|dob|anniv|from|to)$/',$key))$v=app_format_date($v);if($group==='family'&&$c===0&&$v===''&&$i<$spec['capacity'])continue;$cell=$cells[$c+($spec['offset']??0)];app_write_text($cell,$v);
                    if($group==='sea_service'){
                        $run=$cell->getElementsByTagNameNS(APP_WORD_NS,'r')->item(0);$pr=app_children($run,'rPr')[0]??null;
                        if(!$pr){$pr=$doc->createElementNS(APP_WORD_NS,'w:rPr');$run->insertBefore($pr,$run->firstChild);}
                        $size=app_children($pr,'sz')[0]??$doc->createElementNS(APP_WORD_NS,'w:sz');$size->setAttributeNS(APP_WORD_NS,'w:val','16');if(!$size->parentNode)$pr->appendChild($size);
                        $sizeCs=app_children($pr,'szCs')[0]??$doc->createElementNS(APP_WORD_NS,'w:szCs');$sizeCs->setAttributeNS(APP_WORD_NS,'w:val','16');if(!$sizeCs->parentNode)$pr->appendChild($sizeCs);
                        $tcPr=app_children($cell,'tcPr')[0];$margins=app_children($tcPr,'tcMar')[0]??$doc->createElementNS(APP_WORD_NS,'w:tcMar');
                        if(!$margins->parentNode)$tcPr->appendChild($margins);
                        foreach(['top'=>'35','bottom'=>'35','left'=>'20','right'=>'20']as$side=>$val){$margin=app_children($margins,$side)[0]??$doc->createElementNS(APP_WORD_NS,'w:'.$side);$margin->setAttributeNS(APP_WORD_NS,'w:w',$val);$margin->setAttributeNS(APP_WORD_NS,'w:type','dxa');if(!$margin->parentNode)$margins->appendChild($margin);}
                    }
                }
            }
        }
        $body=$doc->getElementsByTagNameNS(APP_WORD_NS,'body')->item(0);$paragraphs=app_children($body,'p');
        $foundWages=false;$foundSignature=false;$sigSlotParagraph=null;$wagesParagraph=null;$declParagraph=null;
        foreach($paragraphs as$i=>$p){$text=app_doc_text($p);
            if(str_contains($text,'Last Drawn Wages:')&&str_contains($text,'Expected Wages:')){
                // One underscore in the expected-wage slot is split into its own run.
                foreach($p->getElementsByTagNameNS(APP_WORD_NS,'t')as$t)if($t->textContent==='Wages: _')$t->textContent='Wages: ';
                app_fill_slots($p,[$data['last_drawn_wages'],$data['expected_wages']]);$foundWages=true;
                $wagesParagraph=$p;
            }
            if(trim($text)==='DECLARATION'&&!$declParagraph){
                $declParagraph=$p;
            }
            if(str_contains($text,'RECEIVED BY')){
                $foundSignature=true;
                $sigSlotParagraph=$paragraphs[$i-1]??$p;
                $formattedSigDate=app_format_date((string)($data['signature_date']??''));
                if($formattedSigDate!==''){
                    $dateText=str_pad($formattedSigDate,11,' ',STR_PAD_BOTH);
                    $replaced=false;
                    foreach($p->getElementsByTagNameNS(APP_WORD_NS,'t')as$t){
                        if(!$replaced&&str_contains($t->textContent,'___________')){
                            $t->textContent=preg_replace('/_{11}/',$dateText,$t->textContent,1);
                            $replaced=true;
                        }
                    }
                }
            }
        }
        if(!$foundWages||!$foundSignature)throw new RuntimeException('Missing wage/signature slots.');
        // Replace the 30 manual blank Enter paragraphs between Table 9 and Last Drawn Wages with one deterministic Page 8 break.
        if($wagesParagraph){
            for($n=$tables[9]->nextSibling;$n&&$n!==$wagesParagraph;$n=$next){
                $next=$n->nextSibling;
                if($n->nodeType===XML_ELEMENT_NODE&&$n->localName==='p'&&trim($n->textContent)==='')$body->removeChild($n);
            }
            app_insert_page_break($doc,$body,$wagesParagraph);
        }
        // Keep Page 8 bank + declaration + signature together by collapsing duplicate empty spacers before DECLARATION.
        if($wagesParagraph&&$declParagraph){
            $prevEmpty=false;
            for($n=$wagesParagraph->nextSibling;$n&&$n!==$declParagraph;$n=$next){
                $next=$n->nextSibling;
                $isEmpty=($n->nodeType===XML_ELEMENT_NODE&&$n->localName==='p'&&trim($n->textContent)==='');
                if($isEmpty){
                    if($prevEmpty)$body->removeChild($n);
                    else app_compact_spacer($doc,$n);
                    $prevEmpty=true;
                } else {
                    $prevEmpty=false;
                }
            }
        }
        // Format Table 5 across Pages 3 and 4: keep 5. Dangerous Cargo Endorsements (Oil, Chemical, Liquefied Gas) together on Page 4 above 6. Indian Courses
        $isPage4=false;
        foreach(app_children($tables[5],'tr')as$row){
            $txt=app_doc_text($row);
            $cells=app_children($row,'tc');
            $firstCol=isset($cells[0])?trim(app_doc_text($cells[0])):'';
            if(str_contains($txt,'5. DANGEROUS CARGO ENDORSEMENTS')||str_contains($txt,'6. INDIAN COURSES'))$isPage4=true;
            $keepRowTogether=str_contains($txt,'1. CDC DETAILS')
                ||str_contains($txt,'2. INDOS DETAILS')
                ||str_contains($txt,'3. LICENSES')
                ||str_contains($txt,'4.TANKER FAMILIARIZATION')
                ||str_contains($txt,'5. DANGEROUS CARGO ENDORSEMENTS')
                ||(str_contains($txt,'Types')&&str_contains($txt,'Grade'))
                ||$firstCol==='Oil'
                ||$firstCol==='Chemical'
                ||str_contains($txt,'6. INDIAN COURSES')
                ||(str_contains($txt,'Course Type')&&str_contains($txt,'Certificate Number'));
            $trPr=app_children($row,'trPr')[0]??$doc->createElementNS(APP_WORD_NS,'w:trPr');
            if(!$trPr->parentNode)$row->insertBefore($trPr,$row->firstChild);
            if(!app_children($trPr,'cantSplit'))$trPr->appendChild($doc->createElementNS(APP_WORD_NS,'w:cantSplit'));
            $trH=app_children($trPr,'trHeight')[0]??$doc->createElementNS(APP_WORD_NS,'w:trHeight');
            $trH->setAttributeNS(APP_WORD_NS,'w:val',$isPage4?'300':'220');$trH->setAttributeNS(APP_WORD_NS,'w:hRule','atLeast');
            if(!$trH->parentNode)$trPr->appendChild($trH);
            $szVal=$isPage4?'18':'16';
            $pad=$isPage4?18:12;
            $lineVal=$isPage4?'215':'205';
            foreach($cells as$tc){
                $tcPr=app_children($tc,'tcPr')[0]??$doc->createElementNS(APP_WORD_NS,'w:tcPr');
                if(!$tcPr->parentNode)$tc->insertBefore($tcPr,$tc->firstChild);
                $va=app_children($tcPr,'vAlign')[0]??$doc->createElementNS(APP_WORD_NS,'w:vAlign');
                $va->setAttributeNS(APP_WORD_NS,'w:val','center');
                if(!$va->parentNode)$tcPr->appendChild($va);
                $tcMar=app_children($tcPr,'tcMar')[0]??$doc->createElementNS(APP_WORD_NS,'w:tcMar');
                if(!$tcMar->parentNode)$tcPr->appendChild($tcMar);
                foreach(['left'=>40,'right'=>40,'top'=>$pad,'bottom'=>$pad]as$side=>$val){
                    $m=app_children($tcMar,$side)[0]??$doc->createElementNS(APP_WORD_NS,'w:'.$side);
                    $m->setAttributeNS(APP_WORD_NS,'w:w',(string)$val);$m->setAttributeNS(APP_WORD_NS,'w:type','dxa');
                    if(!$m->parentNode)$tcMar->appendChild($m);
                }
                foreach(app_children($tc,'p')as$p){
                    $pPr=app_children($p,'pPr')[0]??$doc->createElementNS(APP_WORD_NS,'w:pPr');
                    if(!$pPr->parentNode)$p->insertBefore($pPr,$p->firstChild);
                    if($keepRowTogether&&!app_children($pPr,'keepNext'))$pPr->appendChild($doc->createElementNS(APP_WORD_NS,'w:keepNext'));
                    $sp=app_children($pPr,'spacing')[0]??$doc->createElementNS(APP_WORD_NS,'w:spacing');
                    $sp->setAttributeNS(APP_WORD_NS,'w:after','0');$sp->setAttributeNS(APP_WORD_NS,'w:before','0');$sp->setAttributeNS(APP_WORD_NS,'w:line',$lineVal);$sp->setAttributeNS(APP_WORD_NS,'w:lineRule','auto');
                    if(!$sp->parentNode)$pPr->appendChild($sp);
                    $rPr=app_children($pPr,'rPr')[0]??null;
                    if($rPr){
                        $sz=app_children($rPr,'sz')[0]??null;if($sz)$sz->setAttributeNS(APP_WORD_NS,'w:val',$szVal);
                        $szCs=app_children($rPr,'szCs')[0]??null;if($szCs)$szCs->setAttributeNS(APP_WORD_NS,'w:val',$szVal);
                    }
                    foreach(app_children($p,'r')as$r){
                        $runRPr=app_children($r,'rPr')[0]??$doc->createElementNS(APP_WORD_NS,'w:rPr');
                        if(!$runRPr->parentNode)$r->insertBefore($runRPr,$r->firstChild);
                        $sz=app_children($runRPr,'sz')[0]??$doc->createElementNS(APP_WORD_NS,'w:sz');
                        $sz->setAttributeNS(APP_WORD_NS,'w:val',$szVal);
                        if(!$sz->parentNode)$runRPr->appendChild($sz);
                        $szCs=app_children($runRPr,'szCs')[0]??null;if($szCs)$szCs->setAttributeNS(APP_WORD_NS,'w:val',$szVal);
                    }
                }
            }
        }
        // Format Table 6 onto Page 5 with compact row heights so all 28+ courses stay on Page 5 cleanly
        foreach(app_children($tables[6],'tr')as$row){
            $txt=app_doc_text($row);
            $isMulti=str_contains($txt,'BRIDGE RESOURCE')||str_contains($txt,'BRIDGE TEAM')||str_contains($txt,'ENGINE ROOM')||str_contains($txt,'HIGH VOLTAGE')||str_contains($txt,'RATING FORMING')||str_contains($txt,'LEADERSHIP')||str_contains($txt,'SECURITY AWARENESS')||str_contains($txt,'RADAR NAVIGATION');
            $trPr=app_children($row,'trPr')[0]??$doc->createElementNS(APP_WORD_NS,'w:trPr');
            if(!$trPr->parentNode)$row->insertBefore($trPr,$row->firstChild);
            $trH=app_children($trPr,'trHeight')[0]??$doc->createElementNS(APP_WORD_NS,'w:trHeight');
            $trH->setAttributeNS(APP_WORD_NS,'w:val',$isMulti?'380':'260');$trH->setAttributeNS(APP_WORD_NS,'w:hRule','atLeast');
            if(!$trH->parentNode)$trPr->appendChild($trH);
            foreach(app_children($row,'tc')as$tc){
                $tcPr=app_children($tc,'tcPr')[0]??$doc->createElementNS(APP_WORD_NS,'w:tcPr');
                if(!$tcPr->parentNode)$tc->insertBefore($tcPr,$tc->firstChild);
                $va=app_children($tcPr,'vAlign')[0]??$doc->createElementNS(APP_WORD_NS,'w:vAlign');
                $va->setAttributeNS(APP_WORD_NS,'w:val','center');
                if(!$va->parentNode)$tcPr->appendChild($va);
                foreach(app_children($tc,'p')as$p){
                    $pPr=app_children($p,'pPr')[0]??$doc->createElementNS(APP_WORD_NS,'w:pPr');
                    if(!$pPr->parentNode)$p->insertBefore($pPr,$p->firstChild);
                    $sp=app_children($pPr,'spacing')[0]??$doc->createElementNS(APP_WORD_NS,'w:spacing');
                    $sp->setAttributeNS(APP_WORD_NS,'w:before','10');$sp->setAttributeNS(APP_WORD_NS,'w:after','10');
                    $sp->setAttributeNS(APP_WORD_NS,'w:line','210');$sp->setAttributeNS(APP_WORD_NS,'w:lineRule','auto');
                    if(!$sp->parentNode)$pPr->appendChild($sp);
                    $rPr=app_children($pPr,'rPr')[0]??null;
                    if($rPr){
                        $sz=app_children($rPr,'sz')[0]??null;
                        if($sz&&(int)$sz->getAttributeNS(APP_WORD_NS,'val')>18)$sz->setAttributeNS(APP_WORD_NS,'w:val','18');
                    }
                    foreach(app_children($p,'r')as$r){
                        $runRPr=app_children($r,'rPr')[0]??null;
                        if($runRPr){
                            $sz=app_children($runRPr,'sz')[0]??null;
                            if($sz&&(int)$sz->getAttributeNS(APP_WORD_NS,'val')>18)$sz->setAttributeNS(APP_WORD_NS,'w:val','18');
                        }
                    }
                }
            }
        }
        if($signaturePath&&is_file($signaturePath)&&$relsDoc&&$sigSlotParagraph){
            $sigTarget='media/applicant_signature.png';
            $zip->addFromString('word/'.$sigTarget,file_get_contents($signaturePath));
            $rSig=$relsDoc->createElement('Relationship');
            $rSig->setAttribute('Id','rIdSignature');
            $rSig->setAttribute('Type','http://schemas.openxmlformats.org/officeDocument/2006/relationships/image');
            $rSig->setAttribute('Target',$sigTarget);
            $relsDoc->documentElement->appendChild($rSig);

            // Compute proportional signature dimensions inside max 1.70in x 0.42in box above "SIGNED BY CREW"
            $maxSigW=1554480;$maxSigH=384048;
            $sigInfo=@getimagesize($signaturePath);
            $sigW=$maxSigW;$sigH=$maxSigH;
            if($sigInfo&&$sigInfo[0]>0&&$sigInfo[1]>0){
                $ratio=$sigInfo[0]/$sigInfo[1];
                if($ratio>=($maxSigW/$maxSigH)){$sigH=(int)round($maxSigW/$ratio);}
                else{$sigW=(int)round($maxSigH*$ratio);}
            }
            $sigFrag=$doc->createDocumentFragment();
            $sigFrag->appendXML('<w:r xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><w:drawing><wp:anchor distT="0" distB="0" distL="0" distR="0" simplePos="0" relativeHeight="251659264" behindDoc="0" locked="0" layoutInCell="1" allowOverlap="1"><wp:simplePos x="0" y="0"/><wp:positionH relativeFrom="column"><wp:posOffset>5150000</wp:posOffset></wp:positionH><wp:positionV relativeFrom="paragraph"><wp:posOffset>-114300</wp:posOffset></wp:positionV><wp:extent cx="'.$sigW.'" cy="'.$sigH.'"/><wp:effectExtent l="0" t="0" r="0" b="0"/><wp:wrapNone/><wp:docPr id="102" name="Applicant Signature"/><wp:cNvGraphicFramePr><a:graphicFrameLocks noChangeAspect="1"/></wp:cNvGraphicFramePr><a:graphic><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic><pic:nvPicPr><pic:cNvPr id="102" name="Applicant Signature"/><pic:cNvPicPr><a:picLocks noChangeAspect="1"/></pic:cNvPicPr></pic:nvPicPr><pic:blipFill><a:blip r:embed="rIdSignature"/><pic:stretch><a:fillRect/></pic:stretch></pic:blipFill><pic:spPr bwMode="auto"><a:xfrm><a:off x="0" y="0"/><a:ext cx="'.$sigW.'" cy="'.$sigH.'"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr></pic:pic></a:graphicData></a:graphic></wp:anchor></w:drawing></w:r>');
            $sigSlotParagraph->appendChild($sigFrag);
        }
        if($relsDoc){
            $zip->addFromString('word/_rels/document.xml.rels',$relsDoc->saveXML());
            $typesXml=$zip->getFromName('[Content_Types].xml');
            $mimeMap=['png'=>'image/png','jpg'=>'image/jpeg','jpeg'=>'image/jpeg','webp'=>'image/webp'];
            $needed=[];
            if(!str_contains($typesXml,'Extension="png"'))$needed['png']='image/png';
            if($photoExtAdded&&!str_contains($typesXml,'Extension="'.$photoExtAdded.'"')&&isset($mimeMap[$photoExtAdded]))$needed[$photoExtAdded]=$mimeMap[$photoExtAdded];
            if($needed){
                $defs='';
                foreach($needed as $imgExt=>$imgMime)$defs.='<Default Extension="'.$imgExt.'" ContentType="'.$imgMime.'"/>';
                $typesXml=str_replace('</Types>',$defs.'</Types>',$typesXml);
                $zip->addFromString('[Content_Types].xml',$typesXml);
            }
        }
        $ftr1=$zip->getFromName('word/footer1.xml');
        if(is_string($ftr1)&&str_contains($ftr1,'>Page</w:t>')){
            $zip->addFromString('word/footer1.xml',str_replace('>Page</w:t>','>Page </w:t>',$ftr1));
        }
        $updated=$doc->saveXML();if(str_contains($updated,'{{'))throw new RuntimeException('Unresolved template placeholders.');
        if(!$zip->addFromString('word/document.xml',$updated))throw new RuntimeException('Document write failed.');
    } finally {if(!$zip->close())throw new RuntimeException('Document archive could not be saved.');}
    if(!is_file($output)||filesize($output)<1000)throw new RuntimeException('Generated document is empty.');
}
