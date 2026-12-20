# FitTrack · Verificări înainte de publicare

Evaluare locală din 17 decembrie 2026. Recomand o versiune de test internă. Publicarea generală rămâne condiționată de verificările P0. Marchează fiecare verificare cu versiunea, dispozitivul sau mediul, data și rezultatul. Comenzile de reproducere sunt în [README](../README.md#verification).

## Actualizare din 20 decembrie 2026

- Web. Build de producție și 294 de teste în 62 de fișiere. Verifică dacă scurtăturile deschid Workouts și Nutrition pe un cont autentificat și păstrează protecția rutelor la delogare.
- API. După migrarea la Firebase Admin 14, Mongoose 9 și Zod 4 au trecut 32 de teste. Auditul pachetelor de server a raportat zero probleme. Auditul complet al uneltelor web, inclusiv de dezvoltare, a raportat 21 de rezultate, dintre care unul critic. Urmărește separat tar, sharp și dependențele Angular CLI. Nu folosi actualizare forțată pe produsul publicat.
- MongoDB local cu identități simulate. Testele au verificat scrierea, retrimiterea, citirea, ștergerea și izolarea jurnalelor. Testele de sarcină au avut zero erori. p95 a fost 1.039 ms la 5.000 de cereri simultane mixte și 740 ms la 5.000 de citiri Nutrition. La 25.000 de operații în 60 s au fost 417 cereri/s, p95 de 3 ms, vârf de 19 cereri simultane. Repetă pe staging cu autentificare reală înainte de lansarea la scară.
- Android. Build local debug și AAB nesemnat, 10 teste Java. Verifică pe Android 14+ accesul la pași din Health Connect și declarația de utilizare în Play Console. Pe versiuni mai vechi, controlul de citire trebuie să lipsească. Verifică adăugarea widgetului, ambele acțiuni și deschiderea cu aplicația oprită sau în fundal.
- iOS. Activează HealthKit în profilul de distribuție pentru com.fittrack.app și pregătește semnarea extensiei com.fittrack.app.QuickActions. Testează widgetul mediu pe iOS 17+, ambele linkuri și revenirea din fundal.
- Confidențialitate. Citirea pașilor are loc doar la apăsare. Testează permisiune respinsă, revocată, lipsă de date și zero real. Verifică să nu se dubleze totalurile și să nu apară datele dispozitivului în API, analytics, stocare persistentă sau pe widget.
- Progress. În Exercises verifică săptămâna la trecerea dintre luni, două ședințe în aceeași zi, seturile fără greutăți și opțiunile de recuperare. Tired și Sore ascund sugestiile de progresie. Selecția nu se sincronizează.

## Actualizare din 19 decembrie 2026

[Descrieri și instrucțiuni de evaluare pentru magazine](store-listing.md)

Firebase a servit pachetul main-GCPH63DV.js pe /nutrition, iar Render a raportat versiunea c7aa0fd. Pe 38a1c8a au trecut 72 de verificări de layout în Chrome, cu 12 pagini în șase configurații, inclusiv două cu user agent Android. Aceste verificări nu măsoară FPS pe un telefon.

- Web. Build de producție și 290 de teste în 61 de fișiere. Auditul npm cu `--omit=dev` a raportat zero probleme după actualizarea dependențelor. Verifică separat utilitarele de dezvoltare.
- API. Build și 32 de teste trecute, inclusiv agregarea evenimentelor pe minut. Auditul a rămas cu 11 rezultate (2 critice, 1 ridicat și 8 moderate). Revizuiește migrarea MongoDB/Mongoose, Zod și lanțul de dependențe uuid înainte de lansarea generală.
- Verifică în logurile Render mesajul `[api-minute]` după instalarea versiunii. Contoarele sunt locale fiecărui proces. Configurează alerte externe pentru indisponibilitate, răspunsuri 5xx, cereri de peste două secunde și limitări repetate. Oprirea procesului poate pierde ultimul interval.
- Android CI rulează fără OAuth doar în debug. În acest caz testul de pornire nu verifică Google Sign-In, iar bundle-ul de release este omis. Configurează secretul ANDROID_GOOGLE_SERVICES_JSON pentru build-ul complet.
- Verifică pe un cont de test copierea unei zile cu două mese, apoi redeschide jurnalul pe alt dispozitiv. Confirmă că porțiile deja existente rămân intacte și că fiecare porție apare o singură dată. Compară graficul din Progress cu ultimele 12 sesiuni în kg și lb.

### Încărcare locală după actualizarea dependențelor

MongoDB local, identități simulate, fără autentificare Firebase reală. Toate cele trei rulări au avut zero erori și zero reîncercări.

| Scenariu | Operații | p95 | Vârf simultan |
| --- | ---: | ---: | ---: |
| Trafic mixt pe conexiuni deschise, 1.000 de scrieri | 5.000 | 1.316 ms | 5.000 |
| Citirea jurnalului Nutrition | 5.000 | 956 ms | 5.000 |
| 5.000 de utilizatori, o operație la 12 s timp de 60 s | 25.000 | 3 ms | 12 |

Aceste măsurători nu certifică infrastructura de producție. Repetă pe staging cu autentificare reală și limitele de trafic active.

## Dovezi din versiunea locală din 17 decembrie

| Zonă | Rezultat | Limita verificării |
| --- | --- | --- |
| Web | Build de producție reușit, 272 teste în 60 de fișiere. Pachet inițial de 1,32 MB, transfer estimat de Angular la 277 kB. | Au rămas patru avertismente CommonJS pentru Leaflet și React. |
| Interfață | Login, înregistrare și zece pagini cu date de test. Am verificat combinații Light/Dark și Glass/Blur, portret, peisaj și desktop. Lista de activități s-a extins de la 30 la 35. | Fără depășire orizontală la nivel de document în paginile verificate. Rămân de verificat tastatura nativă, fonturile de sistem mărite și cititoarele de ecran. |
| Legends | Cinci portrete color în format WebP cu fundal comun albastru închis. | Verifică miniaturile, cardurile și fiecare plan în ambele teme. |
| Android | 9 teste unitare Java, APK debug semnat, AAB de release nesemnat. Cele 97 de fișiere din directorul web pregătit pentru Android coincid cu cele din fiecare arhivă. | Analiza codului principal și verificarea de release au trecut. Lint complet și testele instrumentate rămân deschise. |
| iOS | Resurse web sincronizate. Fișierele plist, entitlements, manifestul de confidențialitate și proiectul au trecut verificarea de sintaxă. Verificarea tipurilor Swift a folosit SDK-ul de simulator și interfețe Capacitor simulate. | SwiftPM a fost blocat de mediul local. CoreSimulator a refuzat conexiunea. Nu există un build iOS validat. |
| API | Compilare TypeScript și 26 de teste trecute. | Autentificarea reală și infrastructura găzduită necesită teste separate. |

### Ce am măsurat pentru 5.000 de utilizatori

Express și MongoDB au rulat local, cu procese separate pentru server și generatorul de trafic. Testul folosește identități simulate și aplică limita pe cont. Exclude Firebase real, TLS, proxy-ul public și limita de IP. Fiecare serie include și scrieri de greutate. p95 indică timpul în care s-au încheiat 95% dintre operații.

| Scenariu | Operații | p95 | Rezultat |
| --- | ---: | ---: | --- |
| 5.000 de conturi, o cerere la 12 s timp de un minut | 25.000 | 3 ms | 417 cereri/s, maximum 14 în curs simultan, zero erori |
| 5.000 de cereri simultane pe conexiuni deschise anterior | 5.000 | 1.293 ms | Zero erori |
| Trei serii a câte 5.000 de conexiuni noi, fără reîncercare | 15.000 | 1.329–1.535 ms | Într-o serie au eșuat 115 cereri |
| Trei serii a câte 5.000 de conexiuni noi, cu o reîncercare permisă | 15.000 | 1.365–1.393 ms | 74 de reîncercări, zero erori finale |

## P0 · Înainte de lansare

### Web și PWA

- [ ] Rulează fluxul **Device checks** din GitHub Actions pe versiunea candidat. Verifică toate cele 12 rute din `scripts/visual/check.mjs` în cele șase configurații. Inspectează separat dialogurile de salvare, erorile, stările fără date și numele lungi.
- [ ] În Chrome, Safari și Firefox testează login, recuperarea parolei, Google, revenirea din popup și logout pe domeniul de test. Verifică revenirea la o rută protejată după autentificare și reîncărcarea directă a unei pagini.
- [ ] Instalează PWA, actualizează de la versiunea precedentă și redeschide fără internet. Verifică dacă o intrare alimentară nouă se sincronizează o singură dată după reconectare și dacă schimbarea contului separă datele. Sincronizarea offline verificată acoperă adăugarea individuală, fără editări sau ștergeri.
- [ ] Parcurge toate acțiunile principale cu tastatura și la zoom 200%. Verifică focusul, contrastul, ordinea de navigare și vizibilitatea butoanelor când tastatura mobilă este deschisă.

### Android

- [ ] Cu acces la dependențele AndroidX lipsă local, rulează `./gradlew :app:lintDebug :app:connectedDebugAndroidTest` din directorul Android. Verifică pornirea după instalare curată și după actualizarea unei versiuni vechi.
- [ ] Configurează cele patru variabile de semnare din README în mediul de build. Verifică versiunea și certificatul de distribuție în Firebase, rulează `npm run android:release` și verifică semnătura AAB înainte de distribuția internă.
- [ ] Pe un telefon mediu și un flagship, în același build de release, repetă de trei ori câte 60 s de scroll în History, Workout și Nutrition cu Glass și Blur. Înregistrează cu Perfetto cadrele întârziate, p95 al timpului pe cadru și blocajele de input. Compară aceeași rată de refresh și aceleași date. Investighează diferențele repetabile înainte de a declara rezolvat lagul.
- [ ] Verifică permisiunile refuzate și apoi acordate pentru cameră și GPS, lanterna, scanări consecutive, autentificarea Google, butonul Back și TalkBack. Înregistrează o alergare cu ecranul blocat, revino în aplicație, salvează și compară distanța și traseul cu istoricul.

### iOS

- [ ] Compilează cu dependențele reale și rulează testul de lansare în simulator. Configurează echipa Apple, identificatorul aplicației, capabilitățile și profilul de distribuție. Validează arhiva în Xcode.
- [ ] Activează Sign in with Apple în Apple Developer și Firebase înainte de a seta `FIREBASE_APPLE_SIGN_IN_ENABLED=true`. Verifică succesul, anularea, autentificarea repetată și ștergerea unui cont de test.
- [ ] Pe iPhone 13 și pe un model recent testează Glass, Blur, Dynamic Type, VoiceOver, tastatura și spațiul de lângă indicatorul Home. Repetă testele GPS în fundal, la pierderea semnalului și la redeschidere după întrerupere. Verifică oprirea accesului la locație după finalizare.

### API și infrastructură

- [ ] Pe staging izolat, cu date sintetice și conturi de test autorizate, verifică indexurile MongoDB și lansarea API-ului înainte de actualizarea clienților. Confirmă că versiunile mobile precedente pot citi și salva în continuare.
- [ ] Măsoară autentificarea Firebase, limitele proxy-ului și răspunsurile 429 pe Wi-Fi comun. Limitele curente sunt 600 cereri/minut/IP și 100/minut/cont, în memoria fiecărei instanțe. Înainte de scalarea pe mai multe instanțe, aplică limitele comune la gateway sau într-un depozit partajat și verifică-le prin alternarea instanțelor.
- [ ] Crește treptat traficul până la 5.000 de utilizatori activi și menține sarcina cel puțin o oră. Include istorice lungi, alergări cu GPS, sincronizări, reluări după pierderea conexiunii și vârfuri de login. Monitorizează p95/p99, erorile inițiale și finale, CPU, memorie, conexiuni MongoDB și timpii Firebase.
- [ ] Praguri propuse pentru testul susținut la 417 cereri/s după încălzire — p95 sub 500 ms, sub 0,1% erori finale, zero date pierdute, duplicate sau ajunse la alt cont. Evaluează vârfurile separat. Verifică restabilirea serviciului după restart și alertele pentru indisponibilitate.
- [ ] Testează restaurarea unui backup izolat, revenirea la versiunea anterioară și finalizarea ștergerii unui cont de test inclusiv după întrerupere. Verifică absența tokenurilor, coordonatelor și datelor personale din loguri.

### Distribuție și confidențialitate

- [ ] Verifică de pe un dispozitiv neautentificat URL-urile publice pentru politica de confidențialitate și ștergerea contului. Compară textul, datele colectate de SDK-uri, retenția și permisiunile efective cu declarațiile din cele două magazine.
- [ ] Pregătește capturile reale în ambele teme, descrierile, datele de suport și instrucțiunile pentru evaluatori. Folosește distribuție internă Android și TestFlight înainte de lansarea graduală. Urmărește crash-urile, ANR-urile și erorile de sincronizare pe versiune.

## P1 · Optimizări după măsurători

- [ ] Profilează costul inițial pentru React și hărți, inclusiv pe conexiune lentă. Păstrează un buget de dimensiune și încărcare bazat pe datele reale.
- [ ] Măsoară pornirea conturilor cu ani de istoric. Citirea paginată protejează dimensiunea răspunsurilor, dar graficele parcurg încă toate paginile. Dacă această operație domină, mută agregările pe server și încarcă detaliile la cerere.
