# Premium Live provider preflight — 2026-12-18

## Evidence checked

- LiveKit Acceptable Use Policy: https://livekit.com/legal/acceptable-use-policy (page states last updated 2023-08-07). Its prohibited-content list includes **unlawful pornography**, giving child sexual abuse material and depictions of nudity/sexual activity obtained or disseminated without the depicted person's consent as examples. It separately prohibits content that may be harmful to minors. The policy states the customer is responsible for end-user compliance and applicable laws, including obtaining necessary consent for processing/recording/storage/disposal of user data; LiveKit may warn, suspend, or terminate accounts for violations.
- LiveKit Terms of Service: https://livekit.com/legal/terms-of-service. Section 7.4.1 prohibits content that violates applicable law or the AUP; the terms assign responsibility for user content to the customer. The terms also discuss moderation and suspension in the EU DSA context.

## Project-specific findings

- Existing signed-token integration is present at `/api/livekit/token` and is configured in `livekit-config.js` to use `https://iqzodiac-yrbo.vercel.app`; current regular live sessions use `public.vip_live_sessions` and `iqz-live-<uuid>` room names. Audio rooms use `audio_rooms` and `iqz-audio-<uuid>`.
- The token backend has only existing `audio`/regular `live` access logic. Premium Live therefore needs a distinct endpoint, token authorization path, and `iqz-premium-live-<uuid>` room namespace; do not alter the normal live flow.
- `vip-live.js` states its independent VIP live feature remains disabled pending a real provider and signed playback flow. Current regular live code does have a LiveKit integration, but this review did not inspect secret values or test the production LiveKit account.

## Decision and launch gate

LiveKit's published policy does not state a blanket prohibition on all lawful adult content, but this is not provider-specific written approval for IQZodiac. Use the existing LiveKit technology only for lawful, age-restricted, consensual content, and keep Premium Live disabled until the operator confirms its LiveKit account/plan supports the intended service. Do not transmit minors' content, non-consensual content, or any unlawful pornography. The project needs independent age assurance, content-specific consent records, private storage, and active moderation before any adult stream is enabled.

The product requirement is +18 access with a separate paid ticket for each stream. No payment provider has been selected, so checkout and webhook verification are not implemented. Premium Live remains disabled until the payment provider and its server-side payment verification flow are configured and tested. The database foundation stores per-session ticket price and only accepts paid-ticket confirmation through a service-role-only RPC intended for a verified payment webhook.

This is a product/infrastructure policy check, not legal advice or provider approval.
