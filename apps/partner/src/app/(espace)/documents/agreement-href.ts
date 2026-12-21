/**
 * The address of a version's PDF as `core` prints it (D2 v174), through the portal's route:
 * server-safe, for the firm's list (a server component) and its rows.
 */
export const agreementHref = (id: string) => `/documents/convention/${encodeURIComponent(id)}`
