import { describe, expect, it } from 'vitest';
import { docDanhSach } from './phong';

describe('docDanhSach', () => {
  it('đọc phòng, bỏ chủ đề lạ và dữ liệu hỏng', () => {
    const d = docDanhSach({
      studying: 5,
      common: [{ id: 'a', study: true, look: null }],
      rooms: [
        { id: 'r1', topic: 2, mine: false, host: 'Sao Khuya', faces: [{ id: 'b', study: true, look: 'meo,trang,tai,do,khong,trang,len,reu' }, { id: 'c', study: false, look: 'la,la,la' }] },
        { id: 'r2', topic: 99, faces: [] },
        { topic: 1, faces: [] },
      ],
    })!;
    expect(d).toMatchObject({ dangHoc: 5, coChuDe: true, chung: [{ hoc: true }] });
    expect(d.phong).toHaveLength(1);
    expect(d.phong[0]).toMatchObject({ id: 'r1', ten: 'Ngoại ngữ', chu: 'Sao Khuya', cuaToi: false });
    expect(d.phong[0]!.nguoi.map((n) => [n.nv.loai, n.hoc])).toEqual([['meo', true], [expect.any(String), false]]);
    expect(docDanhSach(null)).toBeNull();
    expect(docDanhSach({ rooms: 1 })).toBeNull();
  });
});
