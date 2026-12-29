import 'reflect-metadata';
import { BadRequestException as Bad, Body, Controller, ForbiddenException as No, Get, Headers, Module, Param, Patch, Post, UnauthorizedException } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { randomBytes, randomInt } from 'crypto';
import { Pool, PoolClient } from 'pg';

const db = new Pool({ connectionString: process.env.DATABASE_URL });
const one = async (c: Pool | PoolClient, sql: string, p: any[] = []) => (await c.query(sql, p)).rows[0];
async function tx<T>(run: (c: PoolClient) => Promise<T>) {
  const c = await db.connect();
  try { await c.query('BEGIN'); const r = await run(c); await c.query('COMMIT'); return r; }
  catch (e) { await c.query('ROLLBACK'); throw e; }
  finally { c.release(); }
}
const shuffle = <T>(a: T[]) => { for (let i = a.length - 1; i > 0; i--) { const j = randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const phoneOf = (p: string) => {
  const n = String(p).replace(/[\s.-]/g, '').replace(/^0/, '+213');
  if (!/^\+213[567]\d{8}$/.test(n)) throw new Bad('Invalid phone number');
  return n;
};
const admin = (k: string) => { if (!process.env.ADMIN_KEY || k !== process.env.ADMIN_KEY) throw new UnauthorizedException('Wrong admin key'); };
const screenOf = async (t: string) => {
  const s = await one(db, 'SELECT * FROM screens WHERE token=$1', [t || '']);
  if (!s) throw new No('Screen not set up: open it from the admin');
  return s;
};

async function reward(c: PoolClient) {
  const s = await one(c, 'SELECT * FROM settings WHERE id=1');
  if (s.mode === 'NONE') return null;
  const claimCode = randomBytes(4).toString('hex').toUpperCase();
  if (s.mode === 'DISCOUNT') return { title: s.discountTitle, text: s.discountText, promoCode: s.promoCode, claimCode };
  // the row lock stops two winners taking the last item
  const p = await one(c, 'SELECT * FROM products WHERE quantity > 0 ORDER BY random() LIMIT 1 FOR UPDATE');
  if (!p) return null;
  await c.query('UPDATE products SET quantity = quantity - 1 WHERE id=$1', [p.id]);
  return { title: p.name, image: p.image, claimCode };
}

@Controller()
class Api {
  @Get('config') config() { return one(db, 'SELECT pairs, attempts, "maxMistakes" FROM settings WHERE id=1'); }

  @Post('play') async play(@Headers('x-screen') t: string, @Body() b: any) {
    const screen = await screenOf(t);
    const name = String(b.fullName ?? '').trim();
    if (name.length < 2) throw new Bad('Enter your full name');
    const phone = phoneOf(b.phone);
    return tx(async c => {
      const s = await one(c, 'SELECT * FROM settings WHERE id=1');
      if (!s.active) throw new No('Game is closed');
      // the upsert also locks this user until commit
      const u = await one(c, 'INSERT INTO users ("fullName",phone,email) VALUES ($1,$2,$3) ON CONFLICT (phone) DO UPDATE SET phone=$2 RETURNING *', [name, phone, b.email || null]);
      if (u.attemptsUsed >= s.attempts) throw new No('No attempts left');
      const cards = (await c.query('SELECT * FROM cards WHERE active ORDER BY random() LIMIT $1', [s.pairs])).rows;
      if (cards.length < s.pairs) throw new Bad('Not enough active cards');
      const layout = shuffle([...cards, ...cards]).map(x => ({ id: x.id, image: x.image }));
      await c.query('UPDATE users SET "attemptsUsed"="attemptsUsed"+1 WHERE id=$1', [u.id]);
      const g = await one(c, `INSERT INTO games ("userId","screenId",layout,"maxMistakes","playStart") VALUES ($1,$2,$3,$4, now() + make_interval(secs => $5)) RETURNING id`,
        [u.id, screen.id, JSON.stringify(layout), s.maxMistakes, s.memorizeSeconds]);
      return { id: g.id, orientation: screen.orientation, maxMistakes: s.maxMistakes, memorizeMs: s.memorizeSeconds * 1000, delayMs: s.delayMs, attemptsLeft: s.attempts - u.attemptsUsed - 1, images: layout.map(x => x.image) };
    });
  }

  @Post('play/:id/moves') async move(@Headers('x-screen') t: string, @Param('id') id: string, @Body() b: any) {
    const screen = await screenOf(t);
    const i = Number(b.position);
    return tx(async c => {
      const g = await one(c, 'SELECT * FROM games WHERE id=$1 FOR UPDATE', [id]);
      if (!g || g.screenId !== screen.id || g.status !== 'PLAYING') throw new No('Game is over');
      if (Date.now() < +g.playStart || !g.layout[i] || g.matched.includes(i) || g.first === i) throw new Bad('Move not allowed');
      let { first, mistakes, matched, status } = g;
      let match: boolean = null, won = null;
      if (first === null) first = i;
      else {
        match = g.layout[first].id === g.layout[i].id;
        if (match) matched = [...matched, first, i];
        else if (++mistakes > g.maxMistakes) status = 'LOST';
        if (matched.length === g.layout.length) { status = 'WON'; won = await reward(c); }
        first = null;
      }
      await c.query(`UPDATE games SET first=$2, mistakes=$3, matched=$4, status=$5, reward=$6, "endedAt"=CASE WHEN $5::text <> 'PLAYING' THEN now() END WHERE id=$1`, [id, first, mistakes, matched, status, won]);
      return { image: g.layout[i].image, match, mistakes, status, playMs: Date.now() - +g.playStart, reward: won };
    });
  }

  @Get('admin/data') async data(@Headers('x-admin-key') k: string) {
    admin(k);
    const q = async (sql: string) => (await db.query(sql)).rows;
    return { settings: await one(db, 'SELECT * FROM settings WHERE id=1'), cards: await q('SELECT * FROM cards ORDER BY name'),
      products: await q('SELECT * FROM products ORDER BY name'), users: await q('SELECT * FROM users ORDER BY "createdAt" DESC'),
      games: await q(`SELECT g.id, g."userId", g.status, g.mistakes, g.reward, g."createdAt", u."fullName", u.phone,
        greatest(0, extract(epoch FROM (coalesce(g."endedAt", now()) - g."playStart")))::int AS seconds FROM games g JOIN users u ON u.id = g."userId" ORDER BY g."createdAt" DESC`) };
  }
  @Patch('admin/settings') async settings(@Headers('x-admin-key') k: string, @Body() b: any) {
    admin(k);
    const cols = ['pairs','memorizeSeconds','maxMistakes','attempts','delayMs','active','mode','discountTitle','discountText','promoCode'].filter(x => x in b);
    if (cols.length) await db.query(`UPDATE settings SET ${cols.map((x, n) => `"${x}"=$${n + 1}`)} WHERE id=1`, cols.map(x => b[x]));
    return { ok: true };
  }
  @Post('admin/screens') async screen(@Headers('x-admin-key') k: string, @Body() b: any) {
    admin(k);
    const token = randomBytes(24).toString('hex');
    await db.query('INSERT INTO screens (orientation,token) VALUES ($1,$2)', [b.orientation, token]);
    return { token };
  }
  @Post('admin/cards') async card(@Headers('x-admin-key') k: string, @Body() b: any) {
    admin(k); await db.query('INSERT INTO cards (name,image) VALUES ($1,$2)', [b.name, b.image]); return { ok: true };
  }
  @Post('admin/cards/:id/toggle') async toggle(@Headers('x-admin-key') k: string, @Param('id') id: string) {
    admin(k); await db.query('UPDATE cards SET active = NOT active WHERE id=$1', [id]); return { ok: true };
  }
  @Post('admin/products') async product(@Headers('x-admin-key') k: string, @Body() b: any) {
    admin(k); await db.query('INSERT INTO products (name,image,quantity) VALUES ($1,$2,$3)', [b.name, b.image, b.quantity]); return { ok: true };
  }
  @Post('admin/:kind/:id/delete') async remove(@Headers('x-admin-key') k: string, @Param('kind') kind: string, @Param('id') id: string) {
    admin(k);
    if (kind !== 'cards' && kind !== 'products') throw new Bad('Unknown type');
    await db.query(`DELETE FROM ${kind} WHERE id=$1`, [id]); return { ok: true };
  }
  @Post('admin/users/:id/reset') async reset(@Headers('x-admin-key') k: string, @Param('id') id: string) {
    admin(k); await db.query('UPDATE users SET "attemptsUsed"=0 WHERE id=$1', [id]); return { ok: true };
  }
}

@Module({ controllers: [Api] })
class App {}

NestFactory.create<NestExpressApplication>(App).then(app => {
  app.useBodyParser('json', { limit: '3mb' });
  app.enableCors({ origin: ['http://localhost:3000', 'http://localhost:3001'] });
  return app.listen(4000);
});
