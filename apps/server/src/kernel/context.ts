export interface AuthContext {
  token: string;
  tenantId: string;
  loginId: string;
  username: string;
  role: string;
  shared: boolean;
  personId: string | null;
  personName: string | null;
  personTitle: string | null;
  mustChangePassword: boolean;
  /** The cell of this login, null when it has none. */
  cell: string | null;
  /**
   * The capabilities this login's role holds at its plant (ADR 0130), always filled in: the plant's own version of
   * the role when it has one, the built-in ones otherwise. `role` stays the built-in role the login works like.
   */
  grants: readonly string[];
  /** The plant-made role of this login, null on a built-in one. */
  accessRole: { id: string; name: string } | null;
  /** Set while an admin looks at the app as another role, read-only: that role's name. */
  viewingAs?: string;
  /**
   * Set when the caller is one of our own staff under a customer-approved grant (D29), not a sign-in of the
   * plant. `loginId` is then the admin who approved the grant, because rows need a login; this field is what
   * says who really called.
   */
  supportGrantId?: string | null;
}

declare module 'fastify' {
  interface FastifyRequest {
    auth: AuthContext | null;
  }
}
