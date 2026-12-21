# Assistent d'estudi · v0.1

App web instal·lable (PWA) per planificar i registrar l'estudi instrumental. Desenvolupada per Jordi Gallén. Gratuïta, sense comptes, dades al dispositiu.

## Com publicar-la (cal HTTPS perquè funcionin el micròfon i la instal·lació)
Opció A · GitHub Pages: puja aquesta carpeta a un repositori i activa Settings → Pages (branca main, carpeta arrel).
Opció B · Netlify Drop: entra a https://app.netlify.com/drop i arrossega-hi la carpeta descomprimida.

## Com provar-la en local (Mac)
Des d'aquesta carpeta: `python3 -m http.server 8080` i obre http://localhost:8080 amb Chrome.

## Estructura
- index.html, css/app.css, js/*.js — l'app (sense compilació ni dependències externes)
- sw.js, manifest.webmanifest, icons/ — instal·lació i funcionament sense connexió
- vendor/vosk.js — motor de reconeixement de veu (Vosk, Apache 2.0)
- models/ca.tar.gz — model català petit de Vosk (43 MB, Apache 2.0, alphacephei.com). Es baixa només si l'alumne activa la veu, i queda desat al dispositiu.
- models/ca-words.txt.gz — vocabulari del model, per avisar si una paraula de veu no es reconeixerà.

## Dades (compartides amb la futura versió imprimible)
blocs → elements (amb paraula de veu) · sessions → segments {bloc, element, inici, final} + benestar · setmanes (clau = dilluns) → objectius {bloc, element, text, minuts objectiu, historial d'avenç}, classes {data, notes, tasques}, reflexió · dates clau.
La còpia de seguretat és un JSON amb aquesta mateixa estructura.
