/**
 * RegressionCorpus (#1278)
 *
 * AI 구조화 결과의 회귀 테스트 코퍼스.
 * DevDrawer "어색해/잘됨" 버튼으로 수집한 데이터를 저장하여
 * 프롬프트/모델 변경 시 자동 회귀 비교가 가능하게 한다.
 */

import { Entity, PrimaryGeneratedColumn, Column, CreateDateColumn, Index } from 'typeorm';

export type UserLabel = 'awkward' | 'wrong' | 'good';

@Entity('regression_corpus')
@Index(['fixtureId'])
@Index(['userLabel'])
@Index(['source'])
export class RegressionCorpus {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'varchar', length: 255, nullable: true })
  fixtureId: string | null;

  @Column({ type: 'text', nullable: true })
  transcript: string | null;

  @Column({ type: 'jsonb', nullable: true })
  generatedGraphIR: Record<string, unknown> | null;

  @Column({ type: 'varchar', length: 20 })
  userLabel: UserLabel;

  @Column({ type: 'jsonb', nullable: true })
  expectedGraphIR: Record<string, unknown> | null;

  @Column({ type: 'text', nullable: true })
  reason: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  gitSha: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  modelVersion: string | null;

  @Column({ type: 'varchar', length: 100, nullable: true })
  promptVersion: string | null;

  @Column({ type: 'varchar', length: 255, nullable: true })
  seed: string | null;

  @Column({ type: 'varchar', length: 50, default: 'dev-drawer' })
  source: string;

  @Column({ type: 'text', nullable: true })
  prompt: string | null;

  @Column({ type: 'varchar', length: 50, nullable: true })
  mode: string | null;

  @CreateDateColumn({ type: 'timestamp with time zone' })
  createdAt: Date;
}
