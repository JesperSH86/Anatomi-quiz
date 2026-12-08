# Anatomi-quizzen – multiplayer til Teams

En browserbaseret holdquiz til 3.g Idræt B. Indeholder de 12 originale spørgsmål og illustrationerne fra den tilhørende PowerPoint.

## Funktioner

- Læreren opretter en quiz, får en sekstegns spilkode og bestemmer, hvornår spørgsmål åbnes.
- 2–12 hold kan tilmelde sig med holdnavn; én holdkaptajn svarer for hvert hold.
- 12 spørgsmål med åbne svar og pointsatsning på 1–4 point.
- Svar sendes til serveren, læreren vurderer dem og viser pointstillingen.
- Korrekt svar giver +1 til +4 point, forkert svar giver −1 til −4 point; intet svar giver 0.
- Alle skærme opdateres automatisk cirka hvert andet sekund.
- Lærersiden viser vejledende facit med plads til faglig vurdering.
- Ingen elevlogin eller personoplysninger er nødvendige.

## Start lokalt

Kræver Node.js 20 eller nyere:

```bash
npm install
npm start
```

Åbn `http://localhost:3000/teacher` på lærercomputeren. Elever åbner `http://<serveradresse>:3000/play` på deres egen computer. Lokalhost er kun til test på én computer; til elever hjemmefra skal serveren udgives på en offentlig adresse.

## Udgiv gratis på Render

1. Opret et nyt repository på GitHub og upload indholdet af denne mappe. Et **privat** repository er muligt, hvis Render har adgang til det.
2. I Render: **New → Web Service**, forbind repositoryet.
3. Vælg **Node**, region **Frankfurt**, plan **Free** (kontroller planen før oprettelse).
4. Build command: `npm install`. Start command: `npm start`.
5. Del `https://<din-app>.onrender.com/play` i Teams. Åbn selv `/teacher`.

**Vigtig begrænsning:** Denne undervisningsversion opbevarer aktive spil i serverens RAM. På gratis hosting kan appen gå i dvale eller genstarte, og så forsvinder den igangværende quiz. Den bruges derfor bedst i én sammenhængende undervisningssession. For driftsikker brug bør der tilføjes en database til spiltilstand og besvarelser.

**Sikkerhed:** Spilkoden er ikke en adgangskode. Kun den browser, der opretter quizzen, får den hemmelige lærernøgle. Ét elevtoken pr. hold; del ikke lærerkonsollen med eleverne.

## Forbehold ved faglig bedømmelse

Vejledende facit er hjælpetekst og skal vurderes af læreren. Bemærk især spørgsmål 2 (brachialis/biceps) og 10 (gastrocnemius under squat), hvor simplificerede svar ikke altid er biomekanisk præcise.
