import { database } from '../../../../../api/context'
import { answer, documentStorage, obj, route, str } from '../../../../../api/domain'
import { type BrandChange, updateBrand } from '../../../../../domain/firm/brand'

export const dynamic = 'force-dynamic'

/**
 * PAR-61 « Enregistrer »: the firm head's logo and colour. `accent` is `#rrggbb` or null (the
 * default); `logo` is `{ key, name, mimeType, rasterKey? }`, the keys from `firm/brand/uploads`,
 * or null (« Retirer le logo »).
 */
export const PUT = route(
  async ({ body, writer }) => {
    const change: BrandChange = { firmId: str(body, 'firmId') ?? null }
    if ('accent' in body) change.accent = body.accent as string | null
    if ('logo' in body) {
      const logo = obj(body, 'logo') ?? {}
      change.logo =
        body.logo === null
          ? null
          : {
              key: str(logo, 'key') ?? '',
              name: str(logo, 'name') ?? '',
              mimeType: str(logo, 'mimeType') ?? '',
              rasterKey: str(logo, 'rasterKey'),
            }
    }
    return answer(await updateBrand(database(), writer(), documentStorage(), change))
  },
  { body: true },
)
