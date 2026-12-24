# Login page redesign ("Ticket party")

Approved by the owner on 2026-12-24 from preview pictures.

## Why

People meet this page in the middle of buying a ticket. It took an extra tap to reach the
phone field, greeted new people with "Welcome back", showed every mistake in a pop-up, and
lost the chosen ticket after signing in with Google.

## Goals

- Google and phone number on one page; the SMS code on a second step.
- The whole SMS code fills in by itself, pastes in one go, and signs in without a button.
- The chosen event, ticket, date and time survive sign-in, with Google as well as phone.
- Mistakes are explained under the field they belong to.
- Lao and English, phone and computer.

## Not included

- No change to how accounts, roles or SMS codes work on the server.
- No new sign-in methods.

## Approaches

- **A. Ticket party (chosen):** logo and brand orange on top, form in a white sheet; an orange
  half with a large ticket on a computer. A guest coming from an event sees that event on the
  ticket.
- **B. Plain:** white page, logo and form only. Clean, but says nothing about events.

## Rules

- One title for new and returning people: "Sign in or create an account".
- Arrow: from the code step back to the phone number; from the first step back to the event
  the guest came from, otherwise home.
- Asking again for the same number while its code is still fresh returns to the code step
  instead of sending (and paying for) another SMS.
- The countdown uses the clock, so it stays right after a visit to the SMS app.
- Google leaves the site, so the chosen ticket waits in `sessionStorage` for up to 30 minutes
  and is removed once used. Without it, the guest returns to the event page as before.
- Cancelling at Google brings the guest back to this page with a message.
- `OtpInput` becomes one real field drawn as six boxes. The event-submission dialog shares it.

## Picture on the left side (added later)

- An admin can put a picture on the left side of the computer page: Site settings → Login
  Picture (`login_picture` site setting). Without one, the orange ticket above stays.
- The logo and one sentence (Lao and English, 90 letters at most) lie on top, and can be turned
  off when the picture already has them. A guest coming from an event always sees that event.
- The picture fills the side, so its edges are cut differently on each screen. The admin page
  shows a computer and a tablet, and offers a template (1800 × 1800 px).
- Phones neither show nor download it. If it cannot be loaded, the orange ticket shows.
- `LoginSide` draws the side both on the login page and in the admin preview.
