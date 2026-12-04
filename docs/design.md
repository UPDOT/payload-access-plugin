# payload-access-plugin: editable roles and an access matrix for Payload

Status: draft for approval · 2026-12-04 · first consumer: UPDOT/cambiar (TEACHSIM-38)

## Why

TEACHSIM-38 asks for collection- and field-level access rules for Admin, Content lead and SME
author. Today those three roles and every rule are code (`apps/cms/src/access/roles.ts`, used in 7
files), so adding a role or changing what a role can do needs a developer and a deploy. Your
partner wants admins to create roles and manage access themselves, in a matrix, with guardrails:
publishing stays locked to admin and content lead.

They also want it reusable: built as a **separate, public, general-purpose Payload plugin** in
its own UPDOT repo, like `UPDOT/payload-auth-plugin`, following Payload's current plugin guide,
and then used in cambiar as one consumer among many. Nothing in the plugin may know about
cambiar.

## Decided by your partner

- Editable roles with guardrails; publish stays locked to admin and content lead (in cambiar).
- Build it as a plugin, in a **separate public repo** under UPDOT, MIT, published to npm; cambiar
  installs it from npm.
- First release covers: (1) roles as records, several per user, permissions add up; (2) a matrix
  of collections **and globals** × actions, plus app-defined custom actions; (3) locked roles,
  locked permissions and a super-admin bypass, set in code; (4) field-level read and edit; (5)
  "own records only" scope; (6) wizard, matrix screen, nav items hidden when not allowed, and a
  "my permissions" endpoint. Later: condition builder, multi-tenant roles, time-limited grants.
- Matrix granularity for cambiar: collection × action (option A).
- Matrix layout **B**: one screen, rows are collection + action, columns are roles, with filters
  (collection group, "show only differences").
- Wizard **A**: "+" on the matrix opens a side drawer with five steps (Name · Start from ·
  Permissions · Fields & globals · Review); on finish the new column appears filled in.
- Cambiar guardrails: admin role locked; only admins manage roles and assign them; the research
  rules (published versions immutable, Mursion IDs hidden from TLX, drafts never public) stay in
  code and can't be loosened by the matrix; every role change is versioned and audit-logged;
  content lead and SME author become editable roles seeded with today's permissions.

## Goals

- Any Payload 3 app adds the plugin with a few lines and gets: a Roles collection, a roles field
  on its users, an Access matrix screen, the wizard, and enforcement on every governed collection
  and global.
- A developer can say, in code, what may never change (locked roles, locked permissions, who is a
  super admin, who manages roles), and the screen shows those cells as locked.
- Access the app already defines keeps working. The plugin can only **narrow** it: a role grants
  what the app's own rules already allow, never more.
- Permission changes take effect on the next request, without signing out.

## Non-goals (first release)

- A condition builder ("where status is X"), multi-tenant roles, time-limited grants.
- API keys and service accounts (cambiar's TEACHSIM-39 stays separate; the plugin reads whatever
  `req.user` is).
- Payload 4 (the official template now targets 4.0 beta; support it in a later major).
- Audit logging inside the plugin; apps use their own (cambiar's audit log plugin covers the
  roles collection).

## Anti-goals

- A matrix cell that loosens a rule the app enforces in code.
- Any app-specific name, field or rule inside the plugin.
- Permissions baked into the login token, so a change waits for the next sign-in.
- A user able to give themselves more access, or an admin able to lock everyone out.

## Constraints

- Payload `^3` peer dependency, tested at least on the version cambiar runs (3.90) and the lowest
  3.x the builder verifies. Postgres, SQLite and MongoDB adapters all work (the plugin stores
  permissions as JSON on the role).
- Follows Payload's plugin guide: `npx create-payload-app@latest --template plugin` from the 3.x
  line; plugin code in `src/`, a `dev/` app for development and tests; options in, config out;
  spread existing collections, globals, hooks, endpoints; await an existing `onInit`; an
  `enabled` option that still adds the schema (so turning it off doesn't drop tables) but skips
  enforcement and screens; exported, documented options type.
- cambiar rules apply to the cambiar side only: no `overrideAccess` outside seeds and plugins,
  API contract regenerated, breaking changes labelled, e2e for access changes.

## Approaches considered

| | How | Trade-off |
|---|---|---|
| 1 | Roles section inside cambiar | Least work; not reusable. |
| 2 | One access-policy global holding the whole matrix | Full snapshot per save; concurrent edits overwrite; user roles not referentially checked. |
| **3 (picked)** | Our own plugin, roles as records (approach 1's model), in a separate repo | Reusable across UPDOT projects and testable on its own; more design up front, admin screens in a library. |

Off-the-shelf plugins were considered and dropped: none we trust to compose with an app's existing
access and code-level locks. (`payload-rbac-plugin` on npm is a third-party package, so the name differs.)

## Design: the plugin

**`payload-access-plugin`** on npm and as the repo `UPDOT/payload-access-plugin` (decided by your
partner). Published from the npm account `sourabpramanik`: GitHub Actions publishes with that
account's token, stored as a repo secret. Until the first release, cambiar installs from GitHub.

### Options

```ts
accessPlugin({
  enabled?: boolean                       // default true
  users?: CollectionSlug | CollectionSlug[] // auth collections that get a roles field; default the admin user collection
  roles?: {
    slug?: string                         // default 'roles'
    overrides?: (c: CollectionConfig) => CollectionConfig
    seed?: RoleSeed[]                     // created on init when missing (by slug); never overwritten
  }
  govern?: {                              // what appears in the matrix and is enforced
    collections?: true | CollectionSlug[] | { include?, exclude? }   // default all except roles and Payload internals
    globals?: true | GlobalSlug[] | { include?, exclude? }
    fields?: boolean | Record<CollectionSlug | GlobalSlug, string[]> // field-level rows; default named top-level fields
  }
  actions?: CustomAction[]                // app-defined, e.g. { name: 'publish', label, appliesTo }
  ownership?: Record<CollectionSlug, string> | { field: string }    // enables "own" scope; plugin adds a createdBy field when asked
  superAdmin?: (user) => boolean          // bypasses the matrix (still not app code rules)
  manageRoles?: (user) => boolean         // who may edit roles and assign them; default superAdmin
  locks?: Lock[]                          // code-level values the matrix shows and can't change
  defaultRoles?: string[]                 // given to a new user when none are set
  cache?: { ttlSeconds?: number }         // role lookups; default per request + 30 s process cache
  admin?: { group?: string, path?: string, label?: string }   // where the matrix screen lives
  i18n?: Partial<Translations>
})
```

`Lock` is `{ roles: string[] | '*', target: CollectionSlug | GlobalSlug | '*', action: string,
value: 'allow' | 'deny' | 'own' }`. Locks win over role data.

### Actions

- Collections: `read`, `create`, `update`, `delete`, `readVersions`, and `publish` for collections
  with drafts (enforced on create and update when `_status` becomes `published`).
- Globals: `read`, `update`, `readVersions`, `publish` when drafts are on.
- Custom actions from `actions`, stored and shown like the others, and checked by the app with
  `can(req, target, action)`.
- Values: `none`, `all`, and `own` where ownership is configured. Fields: `hidden`, `readOnly`, or
  inherit.

### Data

- `roles` collection: `name`, `slug` (unique, fixed once created), `description`, `locked`
  (read-only, set from seeds/locks), `permissions` (JSON validated against a schema the plugin
  builds from the governed config). Versions on (every save kept), drafts off.
- Users: a `roles` hasMany relationship to `roles`, update access = `manageRoles`.
- Unknown targets in stored JSON (a collection removed from the app) are ignored and shown as
  "no longer in the app" in the matrix.

### Enforcement

- For each governed collection and global the plugin wraps every access function:
  `final = appAccess AND roleAccess`. Booleans and `Where` results combine (`and` of both wheres).
  Missing app access counts as Payload's default (signed in).
- `roleAccess` resolves the user's roles (once per request on `req.context`, plus a short process
  cache invalidated by the roles collection's `afterChange`), merges them (most permissive wins:
  `all` > `own` > `none`; a field is hidden only if every role hides it), applies `locks`, then
  `superAdmin`.
- `own` becomes `{ [ownerField]: { equals: user.id } }`.
- Field rules wrap each governed field's `access.read` / `access.update` with the same AND rule.
- Guardrails in the plugin itself: locked roles refuse update and delete; a user without
  `manageRoles` can't change anyone's roles, their own included; the last user holding a
  `superAdmin` role can't lose it; deleting a role still assigned is refused.

### API

- `GET /api/access-plugin/me`: the signed-in user's merged permissions (for front ends).
- `GET /api/access-plugin/schema`: governed targets, actions, fields, locks (for the matrix).
- Payload's own `/api/access` keeps working and reflects the wrapped rules.
- Exports: `.` (plugin, `can`, `getPermissions`, types), `./client` (matrix, drawer, cells),
  `./rsc` (the screen's server component).

### Admin

- Screen at `/admin/access` (configurable), linked in the nav group the app chooses.
- Matrix B: groups by the collection's own admin group and label; cell click cycles
  none → all → own (own only where configured); locked cells show "locked" with the reason;
  filters: group, role, "show only differences"; save per change set with a summary of what
  changes.
- Drawer wizard A: Name → Start from (blank, copy a role, read-only) → Permissions → Fields &
  globals → Review → Create; the new column appears filled.
- Roles collection keeps its normal list and edit views (for history and audit); the edit view
  shows that role's column.
- Nav items for collections the user can't read are hidden (Payload already does this from
  access; the plugin relies on it).
- Built from `@payloadcms/ui` components so it inherits the app's theme and white-labelling;
  strings translatable, English default.

### Quality

- Vitest integration tests in `dev/` against Postgres (the cambiar database) and SQLite; the
  merge and lock logic unit-tested without Payload.
- Playwright for the matrix and wizard, including axe.
- README with a quick start, every option, recipes (publish lock, own drafts, read-only role),
  and the security model (AND composition, what the plugin never loosens).
- Changesets and a GitHub Actions release to npm with provenance; SemVer, Payload compatibility
  stated per major.

## First consumer: cambiar

This part is built in the cambiar repo after the plugin's first release; it's here so the plugin is designed against a real app.

- Add the plugin from npm (catalog version); `apps/cms` depends on it.
- Governed: the six framework collections, Media, SCORM packages. Not governed (stay in code):
  Users, Audit logs, Roles.
- `superAdmin`: the `admin` role. `manageRoles`: admin. Seeds: `admin` (locked), `content-lead`,
  `sme-author`, each with today's permissions. Lock: `publish` allowed for admin and content-lead
  and denied for every other role, on every governed collection.
- Existing code rules stay and are ANDed: `draftOrPublish`, `preventDeleteOncePublished`,
  `mursionIdAccess`, media and SCORM upload rules. `roles.ts` keeps `canPublish` (now the publish
  lock's source) and gains a thin `can()` re-export.
- Migration: `users.roles` (enum select) becomes a relationship to `roles`; existing values map to
  the seeded role records. `/api/users` changes shape: `api-breaking` label and a migration note
  (no consumer reads users).
- e2e: a role created through the API gets exactly its permissions; publish can't be granted to a
  new role; an SME author still can't publish; admin can't be edited; matrix and wizard pass axe.
- Docs: ADR-0010 (roles as data via the plugin), ARCHITECTURE §3, changeset. TEACHSIM-38 done when
  cambiar runs on the plugin.

## Left to the builder

Template details (SWC build, lint and format tools from the template), package manager (bun, as
UPDOT's auth plugin uses), exact JSON schema shape of `permissions`, cache internals, component
structure, help text, and the lowest Payload 3.x version tested.
