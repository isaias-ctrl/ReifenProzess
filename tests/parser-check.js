const pdfjs = require('pdfjs-dist/legacy/build/pdf.js');
const P = require('../app/parser.js');
const fs=require('fs');
async function pages(f){
 const doc = await pdfjs.getDocument({data:new Uint8Array(fs.readFileSync(f)),verbosity:0}).promise;
 const out=[];
 for(let i=1;i<=doc.numPages;i++){const tc=await (await doc.getPage(i)).getTextContent();
  out.push(tc.items.map(it=>({str:it.str,x:it.transform[4],y:it.transform[5],w:it.width})));}
 return out;
}
(async()=>{
 for (const f of process.argv.slice(2)){
  const r=P.parseOfferPdf(await pages(f));
  console.log('====',f.split('/').pop(),'mitPreisen',r.mitPreisen,'offers',r.offers.length);
  for(const o of r.offers){
    console.log(o.satz,o.belegNr,o.datum,o.kundenNr,o.berater,'|',P.summary(o),'| end',o.endbetrag,'waren',o.warenwert,'mwst',o.mwstBetrag,'|',o.fin,o.schlNr,o.fahrzeug,o.name,'| rdks',o.rdks,'| zub',o.zubehoer.join(','));
    console.log('   felge',JSON.stringify(o.felge)); console.log('   reifen',JSON.stringify(o.reifen));
    for(const p of o.positions) console.log('   ',p.pos,p.typ,JSON.stringify(p.desc),p.menge,p.einzel,p.netto,p.brutto,p.mwstSatz);
  }
 }
})();
