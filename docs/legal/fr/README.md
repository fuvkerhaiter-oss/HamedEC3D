# French legal texts: WEGO SHIIIP operated by Aymen Bensalem EI

Drafts built from the Kbis (104 924 493 R.C.S. Melun, issued 15/05/2026). They are **drafts**: have a lawyer or
accountant review them before publishing.

## Before publishing
1. **Update the Kbis activity** (formalites.entreprises.gouv.fr): add online retail of pet products, rental of online shop space to brands, trade name "WEGO SHIIIP" and domain wegoshiiip.com. Until this is done, do not open checkout.
2. **Stripe account in the seller's own name** (Aymen Bensalem EI), opened by him. His bank account receives the money and he declares the revenue.
3. A written agreement between him and the person running the site (e.g. a service contract invoiced to him).
4. Fill every `[BRACKET]`: SIRET, VAT number or "TVA non applicable, art. 293 B du CGI", contact email and phone, consumer mediator (sign up with one, e.g. CM2C or Medicys), return costs (customer or seller), US return window, publication date, log retention period. Delete the Plausible sentence if analytics is not used.

## Where each text goes (Admin → Website text)
| File | Page slug | Title |
|---|---|---|
| 1-mentions-legales.txt | `legal-notice` | Mentions légales |
| 2-cgv.txt | `terms` | Conditions générales de vente |
| 3-retours.txt | `returns` | Retours et remboursements |
| 4-confidentialite.txt | `privacy` | Politique de confidentialité |
| 5-conditions-location-boutiques.txt | `conditions-location` | Conditions de location des boutiques |

## Admin → Settings → Seller details
- Legal name: `Aymen Bensalem EI` (must match the Terms exactly)
- Registered address: `2 Rue de la Garenne, 77157 Everly, France`
- RCS: `104 924 493 R.C.S. Melun`
- SIRET: from the INSEE avis de situation (starts with 104924493)
- VAT: his FR VAT number, or tick "VAT exempt (art. 293 B du CGI)"
- REA: leave empty (Italian only)

The launch check (/admin/launch) refuses publishing-ready status while any bracket or missing number remains.
English translations can be published alongside, but the French version prevails for French consumers.
