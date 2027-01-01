import { chartColor } from '../utils';
import { distributionSegments } from './distribution.component';

describe('distributionSegments', () => {
  const items = Array.from({ length: 8 }, (_, index) => ({
    id: String(index),
    name: 'Context ' + index,
    color: chartColor(index),
    percentage: 12.5,
  }));

  it('keeps each series when the palette is large enough', () => {
    const six = items.slice(0, 6);
    expect(distributionSegments(six)).toEqual(six);
    expect(distributionSegments([])).toEqual([]);
  });

  it('combines the tail without losing its share or changing the input', () => {
    const segments = distributionSegments(items);
    expect(segments).toHaveLength(6);
    expect(segments[5]).toMatchObject({ name: 'Other', percentage: 37.5 });
    expect(items).toHaveLength(8);
  });
});
