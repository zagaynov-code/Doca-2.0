if (typeof registerPaint !== 'undefined') {
    class SmoothCornersPainterFigmaLike {
        static get inputProperties() {
            return [
                '--corner-radius',
                '--painter-background-color',
                '--painter-border-color',
                '--painter-border-width',
                '--corner-smoothing-factor',
            ];
        }

        paint(ctx, geom, properties) {
            const cornerRadius = parseFloat(properties.get('--corner-radius')?.toString() || '15');
            const backgroundColor = properties.get('--painter-background-color')?.toString() || 'transparent';
            const borderColor = properties.get('--painter-border-color')?.toString() || 'transparent';
            const borderWidth = parseFloat(properties.get('--painter-border-width')?.toString() || '0');
            const smoothingFactor = parseFloat(properties.get('--corner-smoothing-factor')?.toString() || '0.6');

            const width = geom.width;
            const height = geom.height;

            if (width <= 0 || height <= 0) {
                return;
            }

            const baseKappa = 0.5522847498307936;
            const kappaRange = 0.3;
            const effectiveKappa = baseKappa + (kappaRange * smoothingFactor);

            const drawPathWithSmoothCorners = (currentCtx, x, y, w, h, r, k) => {
                r = Math.min(r, w / 2, h / 2);
                if (r < 0) r = 0;

                currentCtx.beginPath();
                currentCtx.moveTo(x + r, y);
                currentCtx.lineTo(x + w - r, y);
                currentCtx.bezierCurveTo(
                    x + w - r + r * k, y,
                    x + w, y + r - r * k,
                    x + w, y + r
                );
                currentCtx.lineTo(x + w, y + h - r);
                currentCtx.bezierCurveTo(
                    x + w, y + h - r + r * k,
                    x + w - r + r * k, y + h,
                    x + w - r, y + h
                );
                currentCtx.lineTo(x + r, y + h);
                currentCtx.bezierCurveTo(
                    x + r - r * k, y + h,
                    x, y + h - r + r * k,
                    x, y + h - r
                );
                currentCtx.lineTo(x, y + r);
                currentCtx.bezierCurveTo(
                    x, y + r - r * k,
                    x + r - r * k, y,
                    x + r, y
                );
                currentCtx.closePath();
            };

            if (borderWidth > 0 && borderColor !== 'transparent') {
                ctx.fillStyle = borderColor;
                drawPathWithSmoothCorners(ctx, 0, 0, width, height, cornerRadius, effectiveKappa);
                ctx.fill();
            }

            const bgX = borderWidth;
            const bgY = borderWidth;
            const bgWidth = Math.max(0, width - 2 * borderWidth);
            const bgHeight = Math.max(0, height - 2 * borderWidth);
            
            let bgRadius = Math.max(0, cornerRadius - borderWidth);
            bgRadius = Math.min(bgRadius, bgWidth / 2, bgHeight / 2);
            if (bgRadius < 0) bgRadius = 0;

            if (bgWidth > 0 && bgHeight > 0) {
                ctx.fillStyle = backgroundColor;
                drawPathWithSmoothCorners(ctx, bgX, bgY, bgWidth, bgHeight, bgRadius, effectiveKappa);
                ctx.fill();
            }
        }
    }

    try {
        registerPaint('smooth-corners', SmoothCornersPainterFigmaLike);
    } catch (e) {
        // console.error('Failed to register SmoothCornersPainterFigmaLike:', e);
    }
} else {
    // console.warn('CSS Paint API (registerPaint) is not supported in this browser.');
}