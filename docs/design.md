# payload-access-plugin: editable roles and an access matrix for Payload

Status: approved · 2026-12-04

## Why

Payload access rules live in code: adding a role or changing what a role can do needs a developer
and a deploy. This plugin lets admins create roles and manage access themselves, in a matrix, with
guardrails the app sets in code (for example, publishing locked to a few roles).

It is a public, general-purpose Payload plugin (MIT, published to npm). Nothing in the plugin knows
about any particular app.

## Decisions

- Editable roles with guardrails set in code.
- A plugin in its own public repo, MIT, published to npm.
- First release covers: (1) roles as records, several per user, permissions add up; (2) a matrix
  of collections **and globals** × actions, plus app-defined custom actions; (3) locked roles,
  locked permissions and a super-admin bypass, set in code; (4) field-level read and edit; (5)
  "own records only" scope; (6) wizard, matrix screen, nav items hidden when not allowed, and a
  "my permissions" endpoint. Later: condition builder, multi-tenant roles, time-limited grants.
- Matrix layout **B**: one screen, rows are collection + action, columns are roles, with filters
  (collection group, "show only differences").
- Wizard **A**: "+" on the matrix opens a side drawer with five steps (Name · Start from ·
  Permissions · Fields & globals · Review); on finish the new column appears filled in.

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
- API keys and service accounts (the plugin reads whatever `req.user` is).
- Payload 4 (the official template now targets 4.0 beta; support it in a later major).
- Audit logging inside the plugin; apps use their own (the roles collection is versioned, so an
  app's audit log can cover it).

## Anti-goals

- A matrix cell that loosens a rule the app enforces in code.
- Any app-specific name, field or rule inside the plugin.
- Permissions baked into the login token, so a change waits for the next sign-in.
- A user able to give themselves more access, or an admin able to lock everyone out.

## Constraints

- Payload `^3` peer dependency, tested on the newest 3.x and the lowest
  3.x the builder verifies. Postgres, SQLite and MongoDB adapters all work (the plugin stores
  permissions as JSON on the role).
- Follows Payload's plugin guide: `npx create-payload-app@latest --template plugin` from the 3.x
  line; plugin code in `src/`, a `dev/` app for development and tests; options in, config out;
  spread existing collections, globals, hooks, endpoints; await an existing `onInit`; an
  `enabled` option that still adds the schema (so turning it off doesn't drop tables) but skips
  enforcement and screens; exported, documented options type.

## Design: the plugin

**`payload-access-plugin`** on npm and as the repo `UPDOT/payload-access-plugin`. GitHub Actions
publishes to npm with a token stored as a repo secret, with provenance.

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
    fields?: boolean | Record<CollectionSlug | GlobalSlug, string[]> // field-level rows; default every named field, including those nested in named groups and named tabs (not only top-level ones; an array or blocks field is one entry)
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

- Vitest integration tests in `dev/` against Postgres, SQLite and MongoDB; the
  merge and lock logic unit-tested without Payload.
- Playwright for the matrix and wizard, including axe.
- README with a quick start, every option, recipes (publish lock, own drafts, read-only role),
  and the security model (AND composition, what the plugin never loosens).
- Changesets and a GitHub Actions release to npm with provenance; SemVer, Payload compatibility
  stated per major.

## Left to the builder

Template details (SWC build, lint and format tools from the template), package manager (bun), exact JSON schema shape of `permissions`, cache internals, component
structure, help text, and the lowest Payload 3.x version tested.
