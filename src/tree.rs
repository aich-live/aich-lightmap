// Regroup whole reference leaves so a tighter box can never hide a grazing hit.
// Each internal node stores both children's slabs in adjacent SIMD lanes.
use super::{Bounds, Branch, Node, Ray, Triangle};
use std::arch::wasm32::*;

#[derive(Clone, Copy)]
struct Range {
    start: usize,
    count: usize,
}

struct Pair {
    slabs: [[v128; 2]; 3],
    children: [Range; 2],
}

pub struct Tree {
    pairs: Vec<Pair>,
    triangles: Vec<Triangle>,
    root: Range,
    bounds: Bounds,
}

const EMPTY: Bounds = Bounds {
    lo: [f64::INFINITY; 3],
    hi: [f64::NEG_INFINITY; 3],
};

impl Bounds {
    fn union(mut self, other: Self) -> Self {
        for i in 0..3 {
            self.lo[i] = self.lo[i].min(other.lo[i]);
            self.hi[i] = self.hi[i].max(other.hi[i]);
        }
        self
    }

    fn area(self) -> f64 {
        let [x, y, z] = super::sub(self.hi, self.lo);
        x * y + y * z + z * x
    }
}

type Leaf = (Bounds, Range);

fn collect(node: Node, leaves: &mut Vec<Leaf>, triangles: &mut Vec<Triangle>) {
    match node.branch {
        Branch::Leaf(batch) => {
            let start = triangles.len();
            let count = batch.len();
            triangles.extend(batch);
            leaves.push((node.bounds, Range { start, count }));
        }
        Branch::Pair(a, b) => {
            collect(*a, leaves, triangles);
            collect(*b, leaves, triangles);
        }
    }
}

const BINS: usize = 12;

fn split(leaves: &mut [Leaf], bounds: Bounds) -> usize {
    let mut best = f64::INFINITY;
    let mut choice = None;
    for axis in 0..3 {
        let scale = BINS as f64 / (bounds.hi[axis] - bounds.lo[axis]);
        let bin = |b: Bounds| {
            let offset = (b.lo[axis] + b.hi[axis]) * 0.5 - bounds.lo[axis];
            ((offset * scale) as usize).min(BINS - 1)
        };
        let mut bins = [(EMPTY, 0); BINS];
        for &(b, _) in leaves.iter() {
            let entry = &mut bins[bin(b)];
            entry.0 = entry.0.union(b);
            entry.1 += 1;
        }
        let merge = |(a, n): (Bounds, usize), &(b, m): &(Bounds, usize)| (a.union(b), n + m);
        let mut suffix = [(EMPTY, 0); BINS];
        suffix[BINS - 1] = bins[BINS - 1];
        for i in (1..BINS - 1).rev() {
            suffix[i] = merge(suffix[i + 1], &bins[i]);
        }
        let mut prefix = (EMPTY, 0);
        for cut in 1..BINS {
            prefix = merge(prefix, &bins[cut - 1]);
            let (left, l) = prefix;
            let (right, r) = suffix[cut];
            let cost = left.area() * l as f64 + right.area() * r as f64;
            if l.min(r) * 4 >= leaves.len() && cost < best {
                choice = Some((axis, scale, cut));
                best = cost;
            }
        }
    }
    let Some((axis, scale, cut)) = choice else {
        return leaves.len() / 2;
    };
    let mut mid = 0;
    for i in 0..leaves.len() {
        let b = leaves[i].0;
        let offset = (b.lo[axis] + b.hi[axis]) * 0.5 - bounds.lo[axis];
        if ((offset * scale) as usize) < cut {
            leaves.swap(i, mid);
            mid += 1;
        }
    }
    mid
}

impl Tree {
    pub fn new(root: Node) -> Self {
        let mut leaves = Vec::new();
        let mut triangles = Vec::new();
        collect(root, &mut leaves, &mut triangles);
        let mut pairs = Vec::new();
        let (bounds, root) = Self::pack(&mut leaves, &mut pairs);
        Self {
            pairs,
            triangles,
            root,
            bounds,
        }
    }

    fn pack(leaves: &mut [Leaf], pairs: &mut Vec<Pair>) -> Leaf {
        if leaves.len() == 1 {
            return leaves[0];
        }
        let bounds = leaves.iter().fold(EMPTY, |a, b| a.union(b.0));
        let mid = split(leaves, bounds);
        let (left, right) = leaves.split_at_mut(mid);
        let (a, l) = Self::pack(left, pairs);
        let (b, r) = Self::pack(right, pairs);
        let slabs = std::array::from_fn(|i| {
            [f64x2(a.lo[i], b.lo[i]), f64x2(a.hi[i], b.hi[i])]
        });
        let start = pairs.len();
        pairs.push(Pair {
            slabs,
            children: [l, r],
        });
        (bounds, Range { start, count: 0 })
    }

    pub fn blocked(&self, ray: &Ray) -> bool {
        if self.triangles.is_empty() || !ray.intersects(self.bounds) {
            return false;
        }
        if ray.inv.iter().all(|x| x.is_finite() && *x != 0.0) {
            self.visit::<false>(self.root, ray)
        } else {
            self.visit::<true>(self.root, ray)
        }
    }

    // Each split retains at most 3/4 of the leaves. Even 2^32 needs < 80 levels.
    fn visit<const PARALLEL: bool>(&self, current: Range, ray: &Ray) -> bool {
        if current.count > 0 {
            let batch = &self.triangles[current.start..current.start + current.count];
            return batch.iter().any(|t| ray.hits(t));
        }
        let pair = &self.pairs[current.start];
        let mask = if !PARALLEL {
            pair.mask(ray)
        } else {
            pair.parallel_mask(ray)
        };
        (mask & 1 != 0 && self.visit::<PARALLEL>(pair.children[0], ray))
            || (mask & 2 != 0 && self.visit::<PARALLEL>(pair.children[1], ray))
    }
}

impl Pair {
    #[inline(always)]
    fn mask(&self, ray: &Ray) -> u8 {
        let mut near = f64x2_splat(0.0);
        let mut far = f64x2_splat(ray.radius);
        for i in 0..3 {
            let start = f64x2_splat(ray.origin[i]);
            let inv = f64x2_splat(ray.inv[i]);
            let a = f64x2_mul(f64x2_sub(self.slabs[i][0], start), inv);
            let b = f64x2_mul(f64x2_sub(self.slabs[i][1], start), inv);
            // Finite inputs and finite nonzero reciprocals exclude NaN even on overflow.
            // Ties can select either zero sign: only inclusive comparisons follow.
            near = f64x2_pmax(near, f64x2_pmin(a, b));
            far = f64x2_pmin(far, f64x2_pmax(a, b));
        }
        i64x2_bitmask(f64x2_ge(far, near))
    }

    fn parallel_mask(&self, ray: &Ray) -> u8 {
        let mut mask = 0;
        for lane in 0..2 {
            let value = |v| {
                if lane == 0 {
                    f64x2_extract_lane::<0>(v)
                } else {
                    f64x2_extract_lane::<1>(v)
                }
            };
            let bounds = Bounds {
                lo: self.slabs.map(|s| value(s[0])),
                hi: self.slabs.map(|s| value(s[1])),
            };
            if ray.intersects(bounds) {
                mask |= 1 << lane;
            }
        }
        mask
    }
}
