const { jsPDF } = require('jspdf');
const d = new jsPDF();
d.setFontSize(12);
d.text(['Autohaus Beispiel GmbH', '', 'Sehr geehrte Damen und Herren,', 'anbei erhalten Sie die Fahrzeugunterlagen.', 'Mit freundlichen Grüßen'], 20, 30);
d.addPage(); d.text(['Zulassungsbescheinigung Teil I', 'A  E-XY 1234E', 'E  WAUZZZFJ5V1031857'], 20, 30);
d.addPage(); d.text(['EG-Übereinstimmungsbescheinigung', 'Teil I: Vollständige Fahrzeuge', '0.1 Fabrikmarke: AUDI', '0.2.1 Handelsbezeichnung: Q3 45 TFSI e', '0.10 Fahrzeug-Identifizierungsnummer: WAUZZZFJ5V1031857'], 20, 30);
d.addPage(); d.text(['26 Kraftstoff: Benzin/Elektro', '35 Reifen/Rad-Kombination: 235/55 R18 104H; 255/40 R20 101V', '0.4 Fahrzeugklasse M1'], 20, 30);
d.addPage(); d.setFillColor(200, 200, 200); d.rect(20, 20, 170, 250, 'F'); // "Scan" ohne Text
require('fs').writeFileSync('mix.pdf', Buffer.from(d.output('arraybuffer')));
console.log('ok');
