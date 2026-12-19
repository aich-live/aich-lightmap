// Each WebAssembly instance owns one hierarchy and reusable transfer buffers.
// Only the module wrapper accesses the raw buffer pointers.
use std::cell::RefCell;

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

enum Branch {
    Leaf(Vec<Triangle>),
    Pair(Box<Node>, Box<Node>),
}

struct Node {
    bounds: Bounds,
    branch: Branch,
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

fn hierarchy(faces: &mut [(Bounds, Triangle)]) -> Node {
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
    let branch = if faces.len() <= 8 {
        Branch::Leaf(
            faces
                .iter()
                .map(|(_, t)| Triangle {
                    a: t.a,
                    u: t.u,
                    v: t.v,
                })
                .collect(),
        )
    } else {
        let mid = partition(faces, bounds);
        let (l, r) = faces.split_at_mut(mid);
        let mut left = Box::new(hierarchy(l));
        let mut right = Box::new(hierarchy(r));
        if right.bounds.lo[2] < left.bounds.lo[2] {
            std::mem::swap(&mut left, &mut right);
        }
        Branch::Pair(left, right)
    };
    Node { bounds, branch }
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

    fn blocked(&self, node: &Node) -> bool {
        if !self.intersects(node.bounds) {
            return false;
        }
        match &node.branch {
            Branch::Leaf(tris) => tris.iter().any(|t| self.hits(t)),
            Branch::Pair(l, r) => self.blocked(l) || self.blocked(r),
        }
    }
}

fn exposure(tree: &Node, p: V, n: V, rays: &[V], radius: f64, bias: f64) -> f32 {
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
        if ray.blocked(tree) {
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
    tree: Option<Node>,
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
        let mut faces: Vec<_> = s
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
        s.indices = Vec::new();
        s.tree = Some(hierarchy(&mut faces));
    });
}

#[no_mangle]
pub fn evaluate(count: usize, radius: f64, bias: f64) -> *const f32 {
    STATE.with_borrow_mut(|s| {
        let tree = s.tree.as_ref().unwrap();
        let (origins, rest) = s.vectors.split_at(count);
        let (normals, rays) = rest.split_at(count);
        s.results.clear();
        s.results.extend(
            origins
                .iter()
                .zip(normals)
                .map(|(&p, &n)| exposure(tree, p, n, rays, radius, bias)),
        );
        s.results.as_ptr()
    })
}
