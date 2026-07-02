const { PGlite } = require('@electric-sql/pglite')
const fs = require('fs')
const path = require('path')

const db = new PGlite()

// Mock pool interface
const pool = {
  query: async (text, params) => {
    if (global.currentRequest) global.currentRequest._queryCount++
    return db.query(text, params)
  },
  connect: async () => {
    return {
      query: async (text, params) => {
        if (global.currentRequest) global.currentRequest._queryCount++
        return db.query(text, params)
      },
      release: () => {}
    }
  },
  on: (event, handler) => {},
}

// Run migrations and seeds on startup
;(async () => {
  try {
    const migration = fs.readFileSync(path.join(__dirname, '../migrations/001_create_tables.sql'), 'utf-8')
    await db.exec(migration)
    
    const seed = fs.readFileSync(path.join(__dirname, '../seeds/seed.sql'), 'utf-8')
    await db.exec(seed)
    console.log('In-memory PostgreSQL ready.')
  } catch (err) {
    console.error('Error initializing DB:', err)
  }
})()

module.exports = pool
