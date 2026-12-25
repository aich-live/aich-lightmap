// Each WebAssembly instance owns one hierarchy and reusable transfer buffers.
// Only the module wrapper accesses the raw buffer pointers.
mod tree;
use std::cell::RefCell;
use tree::{Leaf, Range, Tree};

type V = [f64; 3];

#[link(wasm_import_module = "env")]
extern "C" {
    fn hypot3(x: f64, y: f64, z: f64) -> f64;
}

fn sub(a: V, b: V) -> V {
    std::array::from_fn(|i| a[i] - b[i])
}

fn dot(a: V, b: V) -> f64 {
    a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
}

fn cross(a: V, b: V) -> V {
    [
        a[1] * b[2] - a[2] * b[1],
        a[2] * b[0] - a[0] * b[2],
        a[0] * b[1] - a[1] * b[0],
    ]
}

#[derive(Clone, Copy)]
struct Triangle {
    a: V,
    u: V,
    v: V,
}

#[derive(Clone, Copy)]
struct Bounds {
    lo: V,
    hi: V,
}

fn partition(faces: &mut [(Bounds, Triangle)], bounds: Bounds) -> usize {
    let size = sub(bounds.hi, bounds.lo);
    let mut axis = 0;
    for i in 1..3 {
        if size[i] > size[axis] {
            axis = i;
        }
    }
    let pivot = bounds.lo[axis] + bounds.hi[axis];
    let mut mid = 0;
    for i in 0..faces.len() {
        let b = faces[i].0;
        if b.lo[axis] + b.hi[axis] >= pivot {
            continue;
        }
        faces.swap(mid, i);
        mid += 1;
    }
    if mid.min(faces.len() - mid) * 8 < faces.len() {
        faces.len() / 2
    } else {
        mid
    }
}

// Append the leaves of one subtree in visiting order and return its bounds.
// Shared vectors keep linear memory from growing once per node: V8 may answer each growth
// with a full garbage collection, whose cost follows the size of the caller's heap.
fn hierarchy(
    faces: &mut [(Bounds, Triangle)],
    leaves: &mut Vec<Leaf>,
    triangles: &mut Vec<Triangle>,
) -> Bounds {
    let mut bounds = Bounds {
        lo: [f64::INFINITY; 3],
        hi: [f64::NEG_INFINITY; 3],
    };
    for (b, _) in faces.iter() {
        for i in 0..3 {
            bounds.lo[i] = bounds.lo[i].min(b.lo[i]);
            bounds.hi[i] = bounds.hi[i].max(b.hi[i]);
        }
    }
    if faces.len() <= 8 {
        let start = triangles.len();
        let count = faces.len();
        triangles.extend(faces.iter().map(|f| f.1));
        leaves.push((bounds, Range { start, count }));
        return bounds;
    }
    let mid = partition(faces, bounds);
    let (l, r) = faces.split_at_mut(mid);
    let first = leaves.len();
    let left = hierarchy(l, leaves, triangles);
    let second = leaves.len();
    let right = hierarchy(r, leaves, triangles);
    if right.lo[2] < left.lo[2] {
        leaves[first..].rotate_left(second - first);
    }
    bounds
}

struct Ray {
    origin: V,
    dir: V,
    inv: V,
    radius: f64,
    bias: f64,
}

impl Ray {
    fn intersects(&self, bounds: Bounds) -> bool {
        let mut near = 0.0_f64;
        let mut far = self.radius;
        for i in 0..3 {
            let start = self.origin[i];
            let inv = self.inv[i];
            if !inv.is_finite() {
                if start < bounds.lo[i] || start > bounds.hi[i] {
                    return false;
                }
                continue;
            }
            let a = (bounds.lo[i] - start) * inv;
            let b = (bounds.hi[i] - start) * inv;
            near = near.max(a.min(b));
            far = far.min(a.max(b));
            if far < near {
                return false;
            }
        }
        true
    }

    fn hits(&self, tri: &Triangle) -> bool {
        let p = cross(self.dir, tri.v);
        let det = dot(tri.u, p);
        if det.abs() < 1e-10 {
            return false;
        }
        let delta = sub(self.origin, tri.a);
        let u = dot(delta, p) / det;
        if u < 0.0 || u > 1.0 {
            return false;
        }
        let q = cross(delta, tri.u);
        let v = dot(self.dir, q) / det;
        let t = dot(tri.v, q) / det;
        v >= 0.0 && u + v <= 1.0 && t > self.bias && t < self.radius
    }
}

fn exposure(tree: &Tree, p: V, n: V, rays: &[V], radius: f64, bias: f64, floor: f64) -> f32 {
    let axis = if n[1].abs() > 0.9 {
        [1.0, 0.0, 0.0]
    } else {
        [0.0, 1.0, 0.0]
    };
    let side = cross(axis, n);
    // Use the same host operation as the caller, including its rounding.
    let length = unsafe { hypot3(side[0], side[1], side[2]) };
    let tangent = side.map(|v| v / length);
    let bitangent = cross(n, tangent);
    let origin = std::array::from_fn(|i| p[i] + n[i] * bias);
    let mut hits = 0;
    for &[x, y, z] in rays {
        let dir: V = std::array::from_fn(|i| x * tangent[i] + y * bitangent[i] + z * n[i]);
        let inv = dir.map(|v| 1.0 / v);
        let ray = Ray {
            origin,
            dir,
            inv,
            radius,
            bias,
        };
        let floor_hit =
            dir[1] < 0.0 && origin[1] >= floor - bias && (floor - origin[1]) / dir[1] < radius;
        if floor_hit || tree.blocked(&ray) {
            hits += 1;
        }
    }
    (1.0 - hits as f64 / rays.len() as f64) as f32
}

#[derive(Default)]
struct State {
    vectors: Vec<V>,
    indices: Vec<u32>,
    results: Vec<f32>,
    tree: Option<Tree>,
}

thread_local! {
    static STATE: RefCell<State> = RefCell::default();
}

#[no_mangle]
pub fn vectors(count: usize) -> *mut V {
    STATE.with_borrow_mut(|s| {
        s.vectors.resize(count, [0.0; 3]);
        s.vectors.as_mut_ptr()
    })
}

#[no_mangle]
pub fn indices(count: usize) -> *mut u32 {
    STATE.with_borrow_mut(|s| {
        s.indices.resize(count, 0);
        s.indices.as_mut_ptr()
    })
}

#[no_mangle]
pub fn build() {
    STATE.with_borrow_mut(|s| {
        s.tree = None;
        let faces: Vec<_> = s
            .indices
            .chunks_exact(3)
            .map(|idx| {
                let [a, b, c] = [0, 1, 2].map(|k| s.vectors[idx[k] as usize]);
                let bounds = Bounds {
                    lo: std::array::from_fn(|i| a[i].min(b[i]).min(c[i])),
                    hi: std::array::from_fn(|i| a[i].max(b[i]).max(c[i])),
                };
                (
                    bounds,
                    Triangle {
                        a,
                        u: sub(b, a),
                        v: sub(c, a),
                    },
                )
            })
            .collect();
        s.indices.clear();
        s.tree = Some(Tree::new(faces));
    });
}

#[no_mangle]
pub fn evaluate(count: usize, radius: f64, bias: f64, floor: f64) -> *const f32 {
    STATE.with_borrow_mut(|s| {
        let tree = s.tree.as_ref().unwrap();
        let (origins, rest) = s.vectors.split_at(count);
        let (normals, rays) = rest.split_at(count);
        s.results.clear();
        s.results.extend(
            origins
                .iter()
                .zip(normals)
                .map(|(&p, &n)| exposure(tree, p, n, rays, radius, bias, floor)),
        );
        s.results.as_ptr()
    })
}
