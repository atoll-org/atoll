//! 逻辑像素的二维几何原语。
//!
//! 窗口几何与状态机共用同一套判定，避免两边各写一份「点在矩形内」而边界相差 1px。

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Point {
    pub x: f64,
    pub y: f64,
}

impl Point {
    pub fn new(x: f64, y: f64) -> Self {
        Self { x, y }
    }
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub struct Rect {
    pub x: f64,
    pub y: f64,
    pub width: f64,
    pub height: f64,
}

impl Rect {
    pub fn new(x: f64, y: f64, width: f64, height: f64) -> Self {
        Self {
            x,
            y,
            width,
            height,
        }
    }

    pub fn right(&self) -> f64 {
        self.x + self.width
    }

    pub fn bottom(&self) -> f64 {
        self.y + self.height
    }

    /// 左闭右开：右边界与下边界上的点不算命中。
    ///
    /// 相邻两个矩形共用一条边时，闭区间会让同一点同时命中两边，
    /// 「在胶囊内」与「在面板内」这类判定会互相打架。
    pub fn contains(&self, point: Point) -> bool {
        point.x >= self.x
            && point.x < self.right()
            && point.y >= self.y
            && point.y < self.bottom()
    }

    /// 四边各外扩 `by`，用于「靠近」判定。
    pub fn expand(&self, by: f64) -> Rect {
        Rect::new(
            self.x - by,
            self.y - by,
            self.width + by * 2.0,
            self.height + by * 2.0,
        )
    }

    /// 四边各内缩 `by`，用于从窗口矩形里扣掉透明阴影溢出。
    pub fn shrink(&self, by: f64) -> Rect {
        self.expand(-by)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn unit() -> Rect {
        Rect::new(100.0, 50.0, 200.0, 40.0)
    }

    #[test]
    fn 左上角属于矩形内部() {
        assert!(unit().contains(Point::new(100.0, 50.0)));
    }

    #[test]
    fn 右下边界上的点不算命中() {
        let rect = unit();

        assert!(!rect.contains(Point::new(300.0, 70.0)), "右边界和下边界都应是开区间");
        assert!(rect.contains(Point::new(299.9, 69.9)));
    }

    #[test]
    fn 外扩后原本在边界外的点被纳入() {
        let expanded = unit().expand(16.0);

        assert!(expanded.contains(Point::new(84.0, 50.0)));
        assert!(expanded.contains(Point::new(84.0, 34.0)));
        assert_eq!(expanded.width, 232.0);
    }

    #[test]
    fn 外扩边界外一像素仍不命中() {
        let expanded = unit().expand(16.0);

        assert!(!expanded.contains(Point::new(83.9, 50.0)), "16px 是硬阈值，差 0.1 就不该展开");
    }

    #[test]
    fn 内缩用于扣掉阴影溢出() {
        let inner = unit().shrink(6.0);

        assert_eq!(inner, Rect::new(106.0, 56.0, 188.0, 28.0));
    }
}
