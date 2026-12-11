// Broad phase only. Exact overlap, insertion order and immediate removal are
// retained, including rectangles spanning several cells or negative pixels.
export function createLabelRectangleIndex({ cellWidth = 112, cellHeight = 56 } = {}) {
  const cells = new Map();
  let records = new WeakMap(), order = 0, query = 0;
  const range = b => [Math.floor(b.left / cellWidth), Math.floor(b.right / cellWidth), Math.floor(b.top / cellHeight), Math.floor(b.bottom / cellHeight)];
  const key = (x,y) => `${x},${y}`;
  return {
    clear() { cells.clear(); records = new WeakMap(); order = 0; query = 0; },
    add(item) {
      const record = { item, order: order++, seen: -1, cells: range(item.bounds) };
      records.set(item, record);
      const [x0,x1,y0,y1] = record.cells;
      for (let x=x0;x<=x1;x++) for (let y=y0;y<=y1;y++) {
        const k=key(x,y);let bucket=cells.get(k);
        if (!bucket) cells.set(k,bucket=new Set());
        bucket.add(record);
      }
    },
    remove(item) {
      const record=records.get(item);if(!record)return;
      const [x0,x1,y0,y1]=record.cells;
      for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++) {
        const k=key(x,y),bucket=cells.get(k);bucket.delete(record);if(!bucket.size)cells.delete(k);
      }
      records.delete(item);
    },
    overlaps(bounds) {
      const result=[],token=++query,[x0,x1,y0,y1]=range(bounds);
      for(let x=x0;x<=x1;x++)for(let y=y0;y<=y1;y++) {
        const bucket=cells.get(key(x,y));if(!bucket)continue;
        for(const record of bucket) {
          if(record.seen===token)continue;record.seen=token;
          const b=record.item.bounds;
          if(bounds.left<b.right&&bounds.right>b.left&&bounds.top<b.bottom&&bounds.bottom>b.top)result.push(record);
        }
      }
      result.sort((a,b)=>a.order-b.order);
      return result.map(record=>record.item);
    },
  };
}
