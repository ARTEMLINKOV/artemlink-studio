# ARTEMLINK STUDIO — conversion and UX research notes

This document records the evidence used for the current service-page and checkout improvements. It is not a promise of a particular sales result.

## Research consulted

1. **Miller & Hosanagar, An Empirical Meta-analysis of E-commerce A/B Testing Strategies** (Wharton School, 2020). The analysis covers 2,732 experiments from 252 e-commerce companies across seven industries. It reports that the effect of an intervention depends on both its type and its location in the conversion funnel. Price-related interventions tended to have larger effects near category/product discovery, while shipping-related interventions tended to matter later in checkout.  
   https://mackinstitute.wharton.upenn.edu/wp-content/uploads/2020/11/FP0398a_WP_2020Mar.pdf

2. **Optimal checkout strategies for online retailers**, *Journal of Retailing* 98(3), 2022, DOI: 10.1016/j.jretai.2021.06.001. The paper models how registration requirements and checkout flexibility interact with customer preferences. The practical implication is to avoid demanding account steps before their value is clear and to keep the purchase path understandable.  
   https://doi.org/10.1016/j.jretai.2021.06.001

3. **Baymard Institute, Cart & Checkout UX Research.** Its usability research highlights form complexity, unclear fields, and unexpected steps as common sources of checkout abandonment. Its benchmarks are useful as an applied usability reference, not as a guaranteed forecast for a small audio-production business.  
   https://baymard.com/research/checkout-usability

4. **Conversion Rate Optimization in e-Business: Trust, Design, and Personalization Implications for Landing-Page Design** (Springer, 2026). A survey study of 184 respondents found trust and reliability signals, clear service descriptions, and guarantees/refund information to be highly valued. Its sample is limited, so it should inform hypotheses rather than be treated as universal proof.  
   https://link.springer.com/chapter/10.1007/978-3-032-12968-0_37

5. **European Commission, eSignature FAQ.** A drawn electronic signature can be an electronic-signature mechanism, but the legal effect and assurance level depend on the applicable law and signature type. A simple drawn signature is not the same as a qualified electronic signature.  
   https://ec.europa.eu/digital-building-blocks/sites/spaces/DIGITAL/pages/880312429/eSignature%2BFAQ

6. **NIST SP 800-63B / Digital Identity Guidelines.** Password verifiers should store salted password hashes, not recoverable plaintext passwords. Account recovery should use controlled recovery methods, expiring codes, and notifications.  
   https://pages.nist.gov/800-63-4/sp800-63b.html

## Changes reflected in the product

- Two distinct service journeys: **Mixing & Mastering** and **Distribution**.
- Each service journey cross-recommends the other where it is a natural next step, without forcing a bundle.
- Distribution copy describes preparation, metadata, rights checks, submission, and status follow-up without promising editorial playlist placement, guaranteed streams, or unsupported platform coverage.
- The client journey explains that price, scope, revisions, and due date are agreed before signing.
- The order chat is available before payment so that customers can clarify the scope before committing.
- The contract view separates the full text from the signature area and binds the drawn signature to a specific contract revision hash.
- Existing audio portfolio examples remain the primary proof of work; no invented testimonials, ratings, customer counts, fake scarcity, or fabricated discounts are introduced.

## How to evaluate the 150%+ sales objective

A 150% relative lift means a result 2.5 times the baseline. It cannot be guaranteed by a redesign or by citing research. Establish a baseline first, then compare a single controlled change at a time.

Recommended funnel metrics:

- service-page visits;
- clicks on the mixing and distribution calls to action;
- completed account registrations;
- submitted orders, split by service;
- contracts viewed and signed;
- paid orders and revenue by service;
- combined-service attach rate (mixing/mastering plus distribution).

Report both absolute rates and relative lift. For example, moving from 2% to 3% is a 1 percentage-point increase and a 50% relative lift, not a 150% lift.

Do not start behavioral analytics until the site has a clear privacy notice and appropriate consent/retention rules for the markets in which it operates. Until then, existing order and contract records can measure completed business outcomes, but they cannot provide a reliable visitor-to-order conversion rate.

## Important limitations before public launch

- Email delivery for customer password recovery still needs a configured mail provider. The current recovery flow creates an administrator-visible request and a one-time 30-minute link that the administrator must deliver to the customer.
- The drawn contract signature is a simple electronic signature and evidence of assent. It must not be marketed as a qualified signature or as universally equivalent to a handwritten signature.
- The contract template still needs complete legal identities, governing law, jurisdiction-specific review, and final approval before public commercial use.
- Distribution terms, payout arrangements, territory coverage, delivery windows, and platform availability must be confirmed with the actual distributor before being promised to customers.
