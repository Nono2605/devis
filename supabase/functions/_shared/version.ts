/**
 * Version de la fonction déployée. « npm run push:bundle » remplace la valeur par une empreinte du code
 * (supabase/dashboard/*.ts) et l'écrit aussi dans src/lib/functionVersions.ts : l'app compare les deux
 * (Réglages → Sauvegarde → Vérifier l'installation) pour savoir si la fonction collée dans Supabase est à jour.
 */
export const FUNCTION_VERSION = '__FUNCTION_VERSION__'
