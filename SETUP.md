# Receptia – installation

Webbapp byggd med Vite + TypeScript. Recept och bilder sparas i Supabase bakom inloggning och delas inom ett hushåll.

## Prova direkt (utan konto)

```powershell
npm install
npm run dev
```

Öppna <http://localhost:5180>. I testläget sparas recepten bara i den webbläsaren. De flyttas inte över till Supabase.

## 1. Supabase

1. Skapa ett nytt projekt på supabase.com.
2. **SQL Editor → New query**: klistra in hela [`supabase/schema.sql`](supabase/schema.sql) och klicka **Run**.
3. **Authentication → Users → Add user → Create new user**: skapa ett konto per person och kryssa i **Auto Confirm User**.
4. **Authentication → Sign In / Providers**: stäng av **Allow new users to sign up**.
5. **Edge Functions → Deploy a new function → Via Editor**: döp den till exakt `import-recipe`, ersätt koden med
   [`supabase/functions/import-recipe/index.ts`](supabase/functions/import-recipe/index.ts) och publicera.
   Stäng sedan av **Verify JWT** i funktionens inställningar. Funktionen kontrollerar själv att användaren är inloggad.
6. Kopiera projektets URL och den **publika** nyckeln (publishable) till [`src/config.ts`](src/config.ts).
   Lägg aldrig in en `sb_secret_`- eller `service_role`-nyckel där.

Testa mot databasen med `npm run dev:db`.

## 2. Dela recepten

Första personen loggar in och skapar ett hushåll. Koden finns under **Inställningar**. Nästa person loggar in med sitt eget konto
och skriver in koden.

## 3. Publicera med GitHub Pages

1. Repots **Settings → Pages → Build and deployment → Source**: välj **GitHub Actions**.
2. Varje push till `main` letar efter känsliga uppgifter, kör testerna, bygger och publicerar (se fliken **Actions**).
3. I Supabase: **Authentication → URL Configuration → Site URL** = sidans adress.
4. Öppna adressen i mobilen och välj **Lägg till på hemskärmen**.

Repot är publikt, men recept, bilder och konton ligger bara i Supabase bakom inloggning.
Slå på kontrollen före varje commit en gång per klon: `git config core.hooksPath .githooks`.

## Bra att veta

- Färgteman ligger i [`src/theme.ts`](src/theme.ts). Var och ens val sparas på det egna kontot.
- Länkimporten läser receptdata som sajten själv publicerar (schema.org/Recipe). Sajter utan sådan data, eller som
  blockerar automatisk hämtning, går inte att importera.
- Importerade bilder länkas från originalsajten. Ladda upp en egen bild om den ska finnas kvar säkert.
- Om två personer ändrar samma recept samtidigt gäller den som sparar sist.
