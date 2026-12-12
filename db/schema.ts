import { sqliteTable, integer, text, index } from 'drizzle-orm/sqlite-core';

export const accounts = sqliteTable('accounts', {
  id: text('id').primaryKey(),
  username: text('username').notNull().unique(),
  salt: text('salt').notNull(),
  verifier: text('verifier').notNull(),
  created: integer('created').notNull()
});
export const reports = sqliteTable('reports', {
  id: text('id').primaryKey(),
  owner: text('owner').notNull().references(() => accounts.id, {onDelete:'cascade'}),
  payload: text('payload').notNull(),
  caption: text('caption'),
  created: integer('created').notNull()
}, t => [index('reports_by_owner').on(t.owner,t.created)]);
export const limits = sqliteTable('attempts', {
  bucket: text('bucket').primaryKey(),
  expiry: integer('expiry').notNull(),
  hits: integer('hits').notNull()
}, t => [index('expire_attempts').on(t.expiry)]);
