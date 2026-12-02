import {createServer} from 'node:http';
import {Readable} from 'node:stream';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {DatabaseSync} from 'node:sqlite';
import {createDashboard} from './server.mjs';

const file = name => new URL(name, import.meta.url);
const db = new DatabaseSync(fileURLToPath(file('gpa.sqlite')));
db.exec('PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;');
for (const [table,migration] of [['submissions','0001_submissions'],['accounts','0002_accounts'],['term_number','0003_semesters']]) {
  db.exec('BEGIN IMMEDIATE');
  try {
    const applied = table === 'term_number'
      ? db.prepare("SELECT 1 FROM pragma_table_info('submissions') WHERE name=?").get(table)
      : db.prepare("SELECT 1 FROM sqlite_master WHERE name=? AND type='table'").get(table);
    if (!applied) {
      db.exec(readFileSync(file('drizzle/'+migration+'.sql'), 'utf8'));
    }
    db.exec('COMMIT');
  } catch (error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

const DB = {
  prepare(sql) {
    return {sql, values:[], bind(...values) { return {...this, values}; }};
  },
  batch(statements) {
    db.exec('BEGIN');
    try {
      const result = statements.map(({sql, values}) => {
        const statement = db.prepare(sql);
        if (!statement.columns().length) {
          statement.run(...values);
          return {results:[]};
        }
        return {results:statement.all(...values)};
      });
      db.exec('COMMIT');
      return result;
    } catch (error) {
      db.exec('ROLLBACK');
      throw error;
    }
  }
};

const app = createDashboard(readFileSync(file('index.html'), 'utf8'));
const origin = 'http://127.0.0.1:8787';
createServer(async (incoming, outgoing) => {
  if (incoming.headers.host !== '127.0.0.1:8787') {
    outgoing.writeHead(400).end();
    return;
  }
  try {
    const assets = {
      '/styles.css': ['styles.css', 'text/css; charset=utf-8'],
      '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
    };
    const path = new URL(incoming.url, origin).pathname;
    if (Object.hasOwn(assets, path) && ['GET', 'HEAD'].includes(incoming.method)) {
      const [filename, contentType] = assets[path];
      outgoing.writeHead(200, {'Content-Type': contentType});
      outgoing.end(incoming.method === 'HEAD' ? undefined : readFileSync(file(filename)));
      return;
    }
    const options = {method:incoming.method, headers:incoming.headers};
    if (incoming.method !== 'GET' && incoming.method !== 'HEAD') {
      options.body = Readable.toWeb(incoming);
      options.duplex = 'half';
    }
    const request = new Request(origin + incoming.url, options);
    const response = await app.fetch(request,{DB});
    outgoing.writeHead(response.status,Object.fromEntries(response.headers));
    outgoing.end(Buffer.from(await response.arrayBuffer()));
  } catch {
    outgoing.writeHead(500).end('The dashboard could not process this request.');
  }
}).listen(8787,'127.0.0.1',() => console.log('Open ' + origin + ' in your browser.'));


