import { DEFAULT_SETTINGS } from '../../shared/types';
import type { TFn } from './i18n';

/**
 * The society's name for the current language. While the saved name is still the built-in Bangla name, English shows
 * "Shopno Bilash Ekota Shongho". A name the administrator typed in Settings is always shown exactly as typed.
 */
export const orgDisplay = (orgName: string, t: TFn) => (orgName === DEFAULT_SETTINGS.orgName ? t('brand.org') : orgName);
