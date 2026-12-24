# French legal texts: WEGO SHIIIP operated by Aymen Bensalem EI

Drafts built from the Kbis (104 924 493 R.C.S. Melun, issued 15/05/2026). They are **drafts**: have a lawyer or
accountant review them before publishing.

## Before publishing
1. **Update the Kbis activity** (formalites.entreprises.gouv.fr): add online retail, SaaS, rental of online shop space to brands, trade name "WEGO SHIIIP" and domain wegoshiiip.com. Steps, costs and the text to copy: `Guide-Kbis-WEGO-SHIIIP.pdf` (on the owner's computer, not in this public repository) in this folder. Until this is done, do not open checkout.
2. **Stripe account in the seller's own name** (Aymen Bensalem EI), opened by him. His bank account receives the money and he declares the revenue.
3. A written agreement between him and the person running the site (e.g. a service contract invoiced to him).
4. Fill every `[BRACKET]`: SIRET, VAT number or "TVA non applicable, art. 293 B du CGI", contact email and phone, consumer mediator (sign up with one, e.g. CM2C or Medicys), return costs (customer or seller), US return window, publication date. Delete the Plausible sentence if analytics is not used.

## Where each text goes
The texts live in `src/lib/legal/texts/fr.ts`. Admin → Website text → "French legal texts" → **Load French drafts** puts
them in these pages as drafts, with SIRET, VAT and email copied from Settings (fill Settings first):

| Page slug | Title |
|---|---|
| `legal-notice` | Mentions légales |
| `terms` | Conditions générales de vente |
| `returns` | Retours et remboursements |
| `privacy` | Politique de confidentialité |
| `conditions-location` | Conditions de location des boutiques |

## Admin → Settings → Seller details
- Legal name: `Aymen Bensalem EI` (must match the Terms exactly)
- Registered address: `2 Rue de la Garenne, 77157 Everly, France`
- RCS: `104 924 493 R.C.S. Melun`
- SIRET: from the INSEE avis de situation (starts with 104924493)
- VAT: his FR VAT number, or tick "VAT exempt (art. 293 B du CGI)"
- REA: leave empty (Italian only)

The launch check (/admin/launch) refuses publishing-ready status while any bracket or missing number remains.
English translations can be published alongside, but the French version prevails for French consumers.
