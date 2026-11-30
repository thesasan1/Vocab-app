/**
 * Settings for the privacy policy and terms pages (D-041). The text itself is in the
 * dictionaries (`legal` in en.ts and fa.ts) so both languages stay in step.
 */

/** The day the current text took effect (YYYY-MM-DD). Change it whenever the text changes. */
export const LEGAL_UPDATED = '2026-11-30';

/** True until the owner approves the text; shows a "draft" notice on both pages. */
export const LEGAL_DRAFT = true;

/** The address for privacy and terms requests. Set it before launch; null shows a placeholder line. */
export const LEGAL_CONTACT: string | null = null;
