# Recipes

Short examples for common setups. Each is a fragment of the `accessPlugin` options. The examples use a blog (`posts`, `pages`) and a shop (`orders`).

## Lock publishing to some roles

Deny publishing for everyone, then allow it for named roles. Locks apply in order, so later ones override earlier ones. The matrix shows these cells as locked.

```ts
accessPlugin({
  locks: [
    { action: 'publish', roles: '*', target: '*', value: 'deny' },
    { action: 'publish', roles: ['admin', 'editor'], target: '*', value: 'allow' },
  ],
})
```

`publish` exists on collections and globals that have drafts. Authors can still save drafts.

## Own drafts only

Turn on the `own` scope with an owner field, then give a role `own` for read and update. The plugin adds the owner field (a read-only relationship to the users collection, set on create) when the collection does not have one.

```ts
accessPlugin({
  ownership: { field: 'createdBy' }, // or { posts: 'createdBy' }
  roles: {
    seed: [
      {
        name: 'Author',
        slug: 'author',
        permissions: {
          collections: { posts: { create: 'all', read: 'own', update: 'own' } },
        },
      },
    ],
  },
  locks: [{ action: 'publish', roles: ['author'], target: 'posts', value: 'deny' }],
})
```

An author sees and edits only their own posts and cannot publish them.

## A read-only auditor

A role that reads everything and changes nothing. List the targets you want it to read.

```ts
accessPlugin({
  roles: {
    seed: [
      {
        name: 'Auditor',
        slug: 'auditor',
        permissions: {
          collections: {
            posts: { read: 'all', readVersions: 'all' }, // readVersions needs versions on
            pages: { read: 'all', readVersions: 'all' },
            orders: { read: 'all' },
          },
          globals: { settings: { read: 'all' } },
        },
      },
    ],
  },
  // Make sure no other role can slip a write in for the auditor.
  locks: [
    { action: 'create', roles: ['auditor'], target: '*', value: 'deny' },
    { action: 'update', roles: ['auditor'], target: '*', value: 'deny' },
    { action: 'delete', roles: ['auditor'], target: '*', value: 'deny' },
  ],
})
```

Remember the plugin only narrows your own access rules: the auditor can read only what your collections already let a signed-in user read.

## Hide a field from a role

Field rules are `hidden` or `readOnly`. Fields are governed by default. To limit which fields get a row, set `govern.fields`.

```ts
accessPlugin({
  govern: { fields: { orders: ['internalNote', 'margin'] } },
  roles: {
    seed: [
      {
        name: 'Support',
        slug: 'support',
        permissions: {
          collections: { orders: { read: 'all', update: 'all' } },
          fields: { orders: { margin: 'hidden', internalNote: 'readOnly' } },
        },
      },
    ],
  },
})
```

A field is hidden or read-only for a user only if every role the user holds says so.

## A custom action checked with `can()`

Declare the action so it appears in the matrix, then check it in your own code.

```ts
accessPlugin({
  actions: [{ name: 'export', label: 'Export', appliesTo: ['orders'] }],
  roles: {
    seed: [
      {
        name: 'Accountant',
        slug: 'accountant',
        permissions: { collections: { orders: { read: 'all', export: 'all' } } },
      },
    ],
  },
})
```

```ts
import type { Endpoint } from 'payload'

import { can } from 'payload-access-plugin'

export const exportOrders: Endpoint = {
  method: 'get',
  path: '/orders/export',
  handler: async (req) => {
    if (!(await can(req, 'orders', 'export'))) {
      return Response.json({ errors: [{ message: 'Not allowed.' }] }, { status: 403 })
    }
    // build the export
    return Response.json({ ok: true })
  },
}
```

`can()` reports the role scope only. It does not run the collection's own access rules, so check those too when the action touches documents.
