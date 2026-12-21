import Profile from '../page'

/**
 * The account menu's « Sécurité et préférences » opens PAR-80 on its security section (D2 v144):
 * the same page, at its own address, the section brought into view.
 */
export default function Page() {
  return <Profile searchParams={Promise.resolve({ section: 'securite' })} />
}
