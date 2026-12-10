const normalize = (value) => typeof value === 'bigint' ? Number(value) : value;

export const createSqliteD1Adapter = (database) => {
  const adapter = {
    prepare(sql) {
      let params = [];
      const statement = {
        __sql: sql,
        get __args() { return params; },
        bind(...values) { params = values.map(normalize); return statement; },
        async run() {
          const result = database.prepare(sql).run(...params);
          return { meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } };
        },
        async first() { return database.prepare(sql).get(...params) || null; },
        async all() { return { results: database.prepare(sql).all(...params) }; }
      };
      return statement;
    },
    async batch(statements) {
      database.exec('BEGIN');
      try {
        const results = statements.map((statement) => {
          const result = database.prepare(statement.__sql).run(...statement.__args);
          return { meta: { changes: Number(result.changes), last_row_id: Number(result.lastInsertRowid) } };
        });
        database.exec('COMMIT');
        return results;
      } catch (error) {
        database.exec('ROLLBACK');
        throw error;
      }
    }
  };
  return adapter;
};
