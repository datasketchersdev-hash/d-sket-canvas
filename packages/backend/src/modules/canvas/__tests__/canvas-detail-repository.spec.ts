import type { Repository } from 'typeorm';
import type { Canvas } from '../../../entities/canvas.entity';
import { TypeOrmCanvasRepository } from '../repositories/typeorm-canvas.repository';

describe('canvas detail repository', () => {
  it('loads the primary-key match and its to-one relations without pagination', async () => {
    const result = { id: 'canvas-id', owner: { id: 'owner-id' }, folder: null };
    const query = {
      leftJoin: jest.fn().mockReturnThis(),
      addSelect: jest.fn().mockReturnThis(),
      where: jest.fn().mockReturnThis(),
      getOne: jest.fn().mockResolvedValue(result),
    };
    const typeorm = { createQueryBuilder: jest.fn().mockReturnValue(query) };
    const repository = new TypeOrmCanvasRepository(typeorm as unknown as Repository<Canvas>);

    await expect(repository.findDetailById('canvas-id')).resolves.toBe(result);
    expect(typeorm.createQueryBuilder).toHaveBeenCalledWith('canvas');
    expect(query.leftJoin.mock.calls).toEqual([
      ['canvas.owner', 'owner'],
      ['canvas.folder', 'folder'],
    ]);
    expect(query.addSelect.mock.calls).toEqual([
      [['owner.id', 'owner.name', 'owner.avatar']],
      [['folder.id', 'folder.name']],
    ]);
    expect(query.where).toHaveBeenCalledWith('canvas.id = :id', { id: 'canvas-id' });
    expect(query.getOne).toHaveBeenCalledTimes(1);
  });
});
