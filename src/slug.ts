import type { CollectionSlug } from 'payload'

/** Slugs from options are plain strings; Payload's Local API wants the app's generated union. */
export const asCollection = (slug: string): CollectionSlug => slug as unknown as CollectionSlug
