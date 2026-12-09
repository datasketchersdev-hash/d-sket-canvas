import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getRepositoryToken } from '@nestjs/typeorm';
import * as request from 'supertest';
import { Repository, DeleteResult } from 'typeorm';

import { AppModule } from '../src/app.module';
import { User } from '../src/entities/user.entity';
import { Canvas } from '../src/entities/canvas.entity';
import { MeetingSession, MeetingStatus } from '../src/entities/meeting-session.entity';
import { MeetingTranscript } from '../src/entities/meeting-transcript.entity';
import { generateTestToken, createTestUserInDb } from './helpers/auth.helper';

describe('Meeting API E2E (v1)', () => {
  let app: INestApplication;
  let userRepository: Repository<User>;
  let canvasRepository: Repository<Canvas>;
  let sessionRepository: Repository<MeetingSession>;
  let transcriptRepository: Repository<MeetingTranscript>;

  let hostUser: User;
  let otherUser: User;
  let hostToken: string;
  let canvas: Canvas;

  const API_PREFIX = '/api/v1';

  const createActiveSession = async (title = '회의 세션'): Promise<{ id: string }> => {
    const response = await request(app.getHttpServer())
      .post(`${API_PREFIX}/meeting/start`)
      .set('Authorization', `Bearer ${hostToken}`)
      .send({
        canvasId: canvas.id,
        title,
        language: 'ko',
        options: {
          transcriptEnabled: true,
          summaryEnabled: false,
          mindmapMode: true,
        },
      });

    expect(response.status).toBe(201);
    expect(response.body).toMatchObject({
      id: expect.any(String),
      canvasId: canvas.id,
      status: MeetingStatus.ACTIVE,
    });

    return { id: response.body.id };
  };

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        transform: true,
        transformOptions: {
          enableImplicitConversion: true,
        },
      }),
    );
    await app.init();

    userRepository = moduleFixture.get<Repository<User>>(getRepositoryToken(User));
    canvasRepository = moduleFixture.get<Repository<Canvas>>(getRepositoryToken(Canvas));
    sessionRepository = moduleFixture.get<Repository<MeetingSession>>(getRepositoryToken(MeetingSession));
    transcriptRepository = moduleFixture.get<Repository<MeetingTranscript>>(
      getRepositoryToken(MeetingTranscript),
    );

    hostUser = await createTestUserInDb(userRepository, {
      email: 'meeting-e2e-host@example.com',
      name: 'Meeting E2E Host',
    });

    otherUser = await createTestUserInDb(userRepository, {
      email: 'meeting-e2e-other@example.com',
      name: 'Meeting E2E Other',
    });

    hostToken = generateTestToken(hostUser.id);

    canvas = await canvasRepository.save(
      canvasRepository.create({
        name: 'Meeting API Test Canvas',
        description: 'Meeting API integration test canvas',
        ownerId: hostUser.id,
        isPublic: false,
        nodes: [],
        edges: [],
      }),
    );
  });

  afterAll(async () => {
    const transcriptDelete: DeleteResult = await transcriptRepository.query(
      `DELETE FROM meeting_transcripts WHERE "sessionId" IN (SELECT id FROM meeting_sessions WHERE "canvasId" = $1)`,
      [canvas.id],
    );
    expect((transcriptDelete as { rowCount?: number; affected?: number | null }).affected ??
      (transcriptDelete as { rowCount?: number }).rowCount ??
      0,
    ).toBeGreaterThanOrEqual(0);

    await sessionRepository.delete({ canvasId: canvas.id });
    await canvasRepository.delete({ id: canvas.id });
    await userRepository.delete({ id: hostUser.id });
    await userRepository.delete({ id: otherUser.id });
    await app.close();
  });

  beforeEach(async () => {
    await sessionRepository.delete({ canvasId: canvas.id });
  });

  describe('POST /meeting/start', () => {
    it('should create active meeting session for owner', async () => {
      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/meeting/start`)
        .set('Authorization', `Bearer ${hostToken}`)
        .send({
          canvasId: canvas.id,
          title: '시작 테스트',
          options: {
            transcriptEnabled: true,
            summaryEnabled: true,
            mindmapMode: true,
          },
        });

      expect(response.status).toBe(201);
      expect(response.body).toMatchObject({
        id: expect.any(String),
        canvasId: canvas.id,
        status: MeetingStatus.ACTIVE,
      });
    });

    it('should reject unauthenticated start request', async () => {
      await request(app.getHttpServer())
        .post(`${API_PREFIX}/meeting/start`)
        .send({ canvasId: canvas.id, title: 'NoAuth' })
        .expect(401);
    });

    it('should reject duplicate active session on same canvas', async () => {
      await createActiveSession('중복1');

      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/meeting/start`)
        .set('Authorization', `Bearer ${hostToken}`)
        .send({
          canvasId: canvas.id,
          title: '중복2',
          options: { transcriptEnabled: true, summaryEnabled: true },
        });

      expect(response.status).toBe(400);
      expect(response.body.message).toContain('Canvas already has an ongoing meeting session');
    });

    it('should reject invalid canvas id', async () => {
      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/meeting/start`)
        .set('Authorization', `Bearer ${hostToken}`)
        .send({
          canvasId: 'not-a-uuid',
          title: 'Invalid',
        });

      expect(response.status).toBe(400);
    });
  });

  describe('POST /meeting/:sessionId/pause, /resume, /end', () => {
    it('should pause, resume, then end a meeting session', async () => {
      const session = await createActiveSession('수명주기 테스트');

      const pauseResponse = await request(app.getHttpServer())
        .post(`${API_PREFIX}/meeting/${session.id}/pause`)
        .set('Authorization', `Bearer ${hostToken}`);
      expect(pauseResponse.status).toBe(200);
      expect(pauseResponse.body.status).toBe(MeetingStatus.PAUSED);

      const resumeResponse = await request(app.getHttpServer())
        .post(`${API_PREFIX}/meeting/${session.id}/resume`)
        .set('Authorization', `Bearer ${hostToken}`);
      expect(resumeResponse.status).toBe(200);
      expect(resumeResponse.body.status).toBe(MeetingStatus.ACTIVE);

      const endResponse = await request(app.getHttpServer())
        .post(`${API_PREFIX}/meeting/${session.id}/end`)
        .set('Authorization', `Bearer ${hostToken}`);
      expect(endResponse.status).toBe(200);
      expect(endResponse.body.status).toBe(MeetingStatus.ENDED);

      const ended = await sessionRepository.findOne({ where: { id: session.id } });
      expect(ended).toMatchObject({
        status: MeetingStatus.ENDED,
      });
    });

    it('should reject invalid lifecycle transition', async () => {
      const session = await createActiveSession('오류 테스트');

      const resumeResponse = await request(app.getHttpServer())
        .post(`${API_PREFIX}/meeting/${session.id}/resume`)
        .set('Authorization', `Bearer ${hostToken}`);
      expect(resumeResponse.status).toBe(400);

      const endResponse = await request(app.getHttpServer())
        .post(`${API_PREFIX}/meeting/${session.id}/end`)
        .set('Authorization', `Bearer ${hostToken}`)
        .expect(200);

      const pauseAfterEnd = await request(app.getHttpServer())
        .post(`${API_PREFIX}/meeting/${endResponse.body.id}/pause`)
        .set('Authorization', `Bearer ${hostToken}`);
      expect(pauseAfterEnd.status).toBe(400);
    });
  });

  describe('POST /meeting/:sessionId/transcript', () => {
    it('should store transcript and retrieve ordered list', async () => {
      const session = await createActiveSession('전사 테스트');

      const addFirst = await request(app.getHttpServer())
        .post(`${API_PREFIX}/meeting/${session.id}/transcript`)
        .set('Authorization', `Bearer ${hostToken}`)
        .send({
          text: '첫 번째 발화',
          startMs: 1_100,
          endMs: 1_900,
          speakerId: 's1',
          speakerName: 'speaker',
          confidence: 0.9,
          isStructured: false,
        });

      expect(addFirst.status).toBe(200);
      expect(addFirst.body).toMatchObject({ success: true });

      const addSecond = await request(app.getHttpServer())
        .post(`${API_PREFIX}/meeting/${session.id}/transcript`)
        .set('Authorization', `Bearer ${hostToken}`)
        .send({
          text: '두 번째 발화',
          startMs: 2_100,
          endMs: 2_900,
        });

      expect(addSecond.status).toBe(200);

      const transcriptResponse = await request(app.getHttpServer())
        .get(`${API_PREFIX}/meeting/${session.id}/transcripts`)
        .set('Authorization', `Bearer ${hostToken}`);

      expect(transcriptResponse.status).toBe(200);
      expect(Array.isArray(transcriptResponse.body)).toBe(true);
      expect(transcriptResponse.body.length).toBe(2);
      expect(transcriptResponse.body[0].startMs).toBeLessThanOrEqual(transcriptResponse.body[1].startMs);

      const persisted = await transcriptRepository.findOne({
        where: { sessionId: session.id, text: '첫 번째 발화' },
      });
      expect(persisted).not.toBeNull();
    });

    it('should reject transcript on non-existent session', async () => {
      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/meeting/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa/transcript`)
        .set('Authorization', `Bearer ${hostToken}`)
        .send({ text: 'hello', startMs: 0, endMs: 1000 });

      expect(response.status).toBe(404);
    });

    it('should allow helper endpoint injection in non-production env', async () => {
      const session = await createActiveSession('헬퍼 시뮬레이터 테스트');

      const simulate = await request(app.getHttpServer())
        .post(`${API_PREFIX}/meeting/test/simulate-transcript`)
        .set('Authorization', `Bearer ${hostToken}`)
        .send({ sessionId: session.id, text: '테스트 텍스트' });

      expect(simulate.status).toBe(200);
      expect(simulate.body).toMatchObject({
        success: true,
        bufferWordCount: expect.any(Number),
      });

      const status = await request(app.getHttpServer())
        .get(`${API_PREFIX}/meeting/test/pipeline-status/${session.id}`)
        .set('Authorization', `Bearer ${hostToken}`);

      expect(status.status).toBe(200);
      expect(status.body).toMatchObject({
        sessionId: session.id,
        transcriptCount: expect.any(Number),
        bufferWordCount: expect.any(Number),
        structuringRunsCount: expect.any(Number),
      });
    });

    it('should reject transcript endpoint without token', async () => {
      const session = await createActiveSession('인증체크 테스트');

      const response = await request(app.getHttpServer())
        .post(`${API_PREFIX}/meeting/${session.id}/transcript`)
        .send({ text: '누락 토큰', startMs: 0, endMs: 1 });

      expect(response.status).toBe(401);
    });
  });

  describe('GET /meeting/history/:canvasId', () => {
    it('should return paginated history', async () => {
      const first = await createActiveSession('히스토리 1');
      await request(app.getHttpServer())
        .post(`${API_PREFIX}/meeting/${first.id}/end`)
        .set('Authorization', `Bearer ${hostToken}`)
        .expect(200);

      const second = await createActiveSession('히스토리 2');

      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/meeting/history/${canvas.id}`)
        .set('Authorization', `Bearer ${hostToken}`)
        .query({ page: 1, limit: 20 });
      expect(response.status).toBe(200);
      expect(response.body).toMatchObject({
        items: expect.any(Array),
        total: expect.any(Number),
        page: 1,
        limit: 20,
      });
      expect(response.body.items.length).toBeGreaterThanOrEqual(1);
      expect(response.body.items[0]).toMatchObject({
        id: expect.any(String),
        canvasId: canvas.id,
        status: expect.stringMatching(/active|paused|ended/),
      });

      const secondEnd = await request(app.getHttpServer())
        .post(`${API_PREFIX}/meeting/${second.id}/end`)
        .set('Authorization', `Bearer ${hostToken}`)
        .expect(200);

      const after = await request(app.getHttpServer())
        .get(`${API_PREFIX}/meeting/history/${canvas.id}`)
        .set('Authorization', `Bearer ${hostToken}`)
        .query({ page: 1, limit: 10 });

      expect(after.status).toBe(200);
      expect(after.body.total).toBeGreaterThanOrEqual(2);
      expect(after.body.items.every((item: { canvasId: string }) => item.canvasId === canvas.id)).toBe(
        true,
      );
    });

    it('should reject invalid canvas id', async () => {
      await request(app.getHttpServer())
        .get(`${API_PREFIX}/meeting/history/not-a-uuid`)
        .set('Authorization', `Bearer ${hostToken}`)
        .expect(400);
    });
  });

  describe('GET /meeting/:sessionId/snapshot', () => {
    it('should return null snapshot before meeting ends', async () => {
      const session = await createActiveSession('스냅샷 테스트');
      const beforeSession = await sessionRepository.findOne({
        where: { id: session.id },
        select: ['id', 'diagramSnapshot'],
      });

      const response = await request(app.getHttpServer())
        .get(`${API_PREFIX}/meeting/${session.id}/snapshot`)
        .set('Authorization', `Bearer ${hostToken}`);

      expect(response.status).toBe(200);
      expect(response.body).toBeNull();
    });

    it('should return 404 for unknown session snapshot', async () => {
      await request(app.getHttpServer())
        .get(`${API_PREFIX}/meeting/aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa/snapshot`)
        .set('Authorization', `Bearer ${hostToken}`)
        .expect(404);
    });
  });
});
