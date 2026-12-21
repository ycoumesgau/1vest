/**
 * PAR-61 with a white logo (D2 v211 PAR-61-logo-clair, #1241): a logo too light for the
 * portal's white is never taken. A reading takes the site's darker version when it finds one
 * (state a), else changes nothing (state b); a file dropped here is refused (state c).
 */
export const partnerBrandLightFr = {
  'partner.brand.logo.darker': 'version foncée de votre logo',
  'partner.brand.logo.darker.note':
    'Le logo de votre page d’accueil ({{name}}) est blanc : il ne se lirait pas sur fond blanc. Nous avons pris sa version foncée, trouvée sur votre site. Vérifiez-la dans l’aperçu.',
  'partner.brand.logo.light.site.title': 'Le logo de votre site est blanc.',
  'partner.brand.logo.light.site':
    'Il ne se lirait pas sur fond blanc : votre logo ne change pas. Déposez une version foncée ou en couleur.',
  'partner.brand.logo.light.site.row':
    'Logo refusé : il est blanc et ne se lirait pas sur fond blanc. Nous n’avons pas trouvé de version foncée sur votre site. Déposez un autre fichier, foncé ou en couleur.',
  'partner.brand.logo.light':
    'Fichier refusé : il est blanc et ne se lirait pas sur fond blanc. Déposez une version foncée ou en couleur.',
  'partner.brand.preview.darker': 'Logo repris de votre site, dans sa version foncée.',
  'partner.brand.preview.light':
    'Votre logo ne change pas : le logo trouvé sur votre site est blanc.',
} as const

export const partnerBrandLightEn: Record<keyof typeof partnerBrandLightFr, string> = {
  'partner.brand.logo.darker': 'dark version of your logo',
  'partner.brand.logo.darker.note':
    'The logo on your home page ({{name}}) is white: it would not show on a white background. We took its dark version, found on your site. Check it in the preview.',
  'partner.brand.logo.light.site.title': 'Your site’s logo is white.',
  'partner.brand.logo.light.site':
    'It would not show on a white background: your logo does not change. Upload a dark or coloured version.',
  'partner.brand.logo.light.site.row':
    'Logo refused: it is white and would not show on a white background. We found no dark version on your site. Upload another file, dark or coloured.',
  'partner.brand.logo.light':
    'File refused: it is white and would not show on a white background. Upload a dark or coloured version.',
  'partner.brand.preview.darker': 'Logo taken from your site, in its dark version.',
  'partner.brand.preview.light': 'Your logo does not change: the logo found on your site is white.',
}
