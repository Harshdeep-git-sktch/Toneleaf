// Minimal D1-compatible adapter for Node's built-in SQLite. No third-party packages.
import { DatabaseSync } from 'node:sqlite';
import { readdirSync,readFileSync } from 'node:fs';
export function database(filename=':memory:'){
  const sql = new DatabaseSync(filename);
  sql.exec('PRAGMA foreign_keys=ON');
  const dir=new URL('../drizzle/',import.meta.url);
  const files=readdirSync(dir).filter(n=>n.endsWith('.sql')).sort();
  const version=sql.prepare('PRAGMA user_version').get().user_version;
  for(const [i,file] of files.entries()){
    if(i<version)continue;
    sql.exec('BEGIN;\n'+readFileSync(new URL(file,dir),'utf8')+'\nPRAGMA user_version='+(i+1)+';\nCOMMIT;');
  }
  return {
    close:()=>sql.close(),
    prepare(query){
      const stmt=sql.prepare(query);
      return {bind(...args){return {
        first:()=>stmt.get(...args),
        all:()=>({results:stmt.all(...args)}),
        run:()=>({meta:stmt.run(...args)})
      };}};
    },
  };
}
