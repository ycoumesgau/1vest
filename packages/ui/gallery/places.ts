import type { ComboEntry, Commune } from '../src'

// The lists of the Combobox specimens (D0 v77). A portal loads the whole closed list of countries
// and the official geographic code of the communes (Insee, `@1vest/places`); these are short
// samples of them, checked against that file by `packages/places/src/places.test.ts`.

export const nationalities: ComboEntry[] = [
  ['DZ', 'Algérienne'],
  ['DE', 'Allemande'],
  ['US', 'Américaine'],
  ['BE', 'Belge'],
  ['GB', 'Britannique'],
  ['CA', 'Canadienne'],
  ['CN', 'Chinoise'],
  ['ES', 'Espagnole'],
  ['FR', 'Française'],
  ['GR', 'Grecque'],
  ['IE', 'Irlandaise'],
  ['IT', 'Italienne'],
  ['JP', 'Japonaise'],
  ['LB', 'Libanaise'],
  ['LU', 'Luxembourgeoise'],
  ['MA', 'Marocaine'],
  ['MC', 'Monégasque'],
  ['NL', 'Néerlandaise'],
  ['PL', 'Polonaise'],
  ['PT', 'Portugaise'],
  ['RO', 'Roumaine'],
  ['SN', 'Sénégalaise'],
  ['CH', 'Suisse'],
  ['TN', 'Tunisienne'],
  ['TR', 'Turque'],
  ['UA', 'Ukrainienne'],
].map(([value, label]) => ({ value: value as string, label: label as string }))

const known: Record<string, string[]> = {
  US: ['USA', 'Amérique'],
  GB: ['Angleterre', 'Grande-Bretagne'],
  NL: ['Hollande'],
}

export const countries: ComboEntry[] = [
  ['ZA', 'Afrique du Sud'],
  ['AL', 'Albanie'],
  ['DZ', 'Algérie'],
  ['DE', 'Allemagne'],
  ['AT', 'Autriche'],
  ['BE', 'Belgique'],
  ['BR', 'Brésil'],
  ['CA', 'Canada'],
  ['CN', 'Chine'],
  ['DK', 'Danemark'],
  ['ES', 'Espagne'],
  ['US', 'États-Unis'],
  ['FI', 'Finlande'],
  ['FR', 'France'],
  ['GR', 'Grèce'],
  ['IE', 'Irlande'],
  ['IT', 'Italie'],
  ['JP', 'Japon'],
  ['LB', 'Liban'],
  ['LU', 'Luxembourg'],
  ['MA', 'Maroc'],
  ['MC', 'Monaco'],
  ['NO', 'Norvège'],
  ['NL', 'Pays-Bas'],
  ['PL', 'Pologne'],
  ['PT', 'Portugal'],
  ['RO', 'Roumanie'],
  ['GB', 'Royaume-Uni'],
  ['SN', 'Sénégal'],
  ['SE', 'Suède'],
  ['CH', 'Suisse'],
  ['TN', 'Tunisie'],
  ['TR', 'Turquie'],
  ['UA', 'Ukraine'],
].map(([value, label]) => ({
  value: value as string,
  label: label as string,
  aliases: known[value as string],
}))

const at = (code: string, name: string, department: [string, string], former?: boolean) => ({
  code,
  name,
  department: { code: department[0], name: department[1] },
  former,
})

export const communes: Commune[] = [
  at('74010', 'Annecy', ['74', 'Haute-Savoie']),
  at('74011', 'Annecy-le-Vieux', ['74', 'Haute-Savoie'], true),
  at('33063', 'Bordeaux', ['33', 'Gironde']),
  at('59350', 'Lille', ['59', 'Nord']),
  at('69123', 'Lyon', ['69', 'Rhône']),
  at('13055', 'Marseille', ['13', 'Bouches-du-Rhône']),
  at('44109', 'Nantes', ['44', 'Loire-Atlantique']),
  at('75056', 'Paris', ['75', 'Paris']),
  at('21555', 'Saint-Julien', ['21', 'Côte-d’Or']),
  at('69215', 'Saint-Julien', ['69', 'Rhône']),
  at('74243', 'Saint-Julien-en-Genevois', ['74', 'Haute-Savoie']),
  at('87154', 'Saint-Junien', ['87', 'Haute-Vienne']),
  at('31555', 'Toulouse', ['31', 'Haute-Garonne']),
]
