import { randomUUID } from 'node:crypto';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import request = require('supertest');
import { Repository } from 'typeorm';
import { AppModule } from '../src/app.module';
import { Canvas } from '../src/entities/canvas.entity';
import { User } from '../src/entities/user.entity';
import { AuthService } from '../src/modules/auth/auth.service';

describe('Canvas history (e2e)', () => {
  let app: INestApplication;
  let userRepository: Repository<User>;
  let canvasRepository: Repository<Canvas>;
  let ownerId: string;
  let token: string;
  let canvas: Canvas;

  beforeAll(async () => {
    const module = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = module.createNestApplication();
    app.setGlobalPrefix('api/v1');
    await app.init();

    userRepository = module.get(getRepositoryToken(User));
    canvasRepository = module.get(getRepositoryToken(Canvas));
    const owner = await module.get(AuthService).register({
      email: `history-${randomUUID()}@example.com`,
      name: 'History test',
      password: 'HistoryTest123!',
    });
    ownerId = owner.user.id;
    token = owner.accessToken;
    canvas = await canvasRepository.save(canvasRepository.create({ ownerId, name: 'History fixture' }));
  });

  afterAll(async () => {
    try {
      if (canvas) await canvasRepository.delete(canvas.id);
      if (ownerId) await userRepository.delete(ownerId);
    } finally {
      await app?.close();
    }
  });

  it('requires authentication to read history', async () => {
    await request(app.getHttpServer()).get(`/api/v1/canvas/${canvas.id}/history`).expect(401);
  });

  it('returns a created snapshot in the paginated history and at its version', async () => {
    const route = `/api/v1/canvas/${canvas.id}/history`;
    const authorization = `Bearer ${token}`;
    const created = await request(app.getHttpServer())
      .post(`${route}/snapshot`)
      .set('Authorization', authorization)
      .expect(201);
    expect(created.body).toMatchObject({ version: canvas.version, name: canvas.name });

    const list = await request(app.getHttpServer())
      .get(route)
      .set('Authorization', authorization)
      .expect(200);
    expect(list.body).toMatchObject({
      entries: [expect.objectContaining({ version: canvas.version, userId: ownerId })],
      page: 1, limit: 20, total: 1,
    });
    const snapshot = await request(app.getHttpServer())
      .get(`${route}/snapshot/${canvas.version}`)
      .set('Authorization', authorization)
      .expect(200);
    expect(snapshot.body).toMatchObject({ name: canvas.name, nodes: [], edges: [] });
  });

  it('rejects a nonexistent canvas and a malformed canvas id', async () => {
    const http = request(app.getHttpServer());
    await http.get(`/api/v1/canvas/${randomUUID()}/history`).set('Authorization', `Bearer ${token}`).expect(404);
    await http.get('/api/v1/canvas/invalid-id/history').set('Authorization', `Bearer ${token}`).expect(400);
  });

  it.each(['undo', 'redo'])('reports an empty %s stack for a fresh canvas', async action => {
    const response = await request(app.getHttpServer())
      .post(`/api/v1/canvas/${canvas.id}/history/${action}`)
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(response.body).toMatchObject({ success: false, operation: null });
  });

  it.todo('checks user and date filters against snapshots from two different editors');
  it.todo('restores a previous snapshot over HTTP and verifies the resulting history entry');
  it.todo('checks history HTTP errors with an isolated database failure fixture');
  it.todo('compares snapshot reconstruction when a requested version has no exact snapshot');
  // Realtime broadcasts and simultaneous operations need authenticated socket clients.
  it.todo('observes restore, undo and redo broadcasts from a second connected client');
  it.todo('preserves each editor’s undo history during concurrent operations');
});
