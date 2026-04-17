// 全局变量定义
const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d');

const WALL_THICKNESS = 10;
const BALL_RADIUS = 20;
const BALL_SPEED = 150;
const SWORD_HP = 600;
const ARCHER_HP = 450;
const MAGE_HP = 450;
const SCYTHE_HP = 525;
const MAX_SPEED_MULTIPLIER = 2.5;
const MAX_HP = Math.max(SWORD_HP, ARCHER_HP, MAGE_HP, SCYTHE_HP);

// 伤害设置（混战模式单独配置）
const SWORD_DAMAGE_1V1 = 15;
const SWORD_DAMAGE_BATTLE = 5;
const ARCHER_DAMAGE_1V1 = 10;
const ARCHER_DAMAGE_BATTLE = 1;
const MAGE_DAMAGE_1V1 = 5;
const MAGE_DAMAGE_BATTLE = 1;

// 场地缩小相关
const INITIAL_BOUNDS = { x: 0, y: 0, width: 500, height: 500 };
const MIN_BOUNDS_RATIO = 0.35;
let currentBounds = { ...INITIAL_BOUNDS };

// 混战模式场地设置
const BATTLE_ROYALE_CANVAS_SIZE = 800;
const BATTLE_ROYALE_BOUNDS = { x: 0, y: 0, width: BATTLE_ROYALE_CANVAS_SIZE, height: BATTLE_ROYALE_CANVAS_SIZE };

// 混战模式障碍物
const OBSTACLES = [
    // 中心障碍物（大方块）
    { x: 350, y: 350, width: 100, height: 100, type: 'center' },
    // 四个角落的小障碍物
    { x: 80, y: 80, width: 50, height: 50, type: 'corner' },
    { x: 670, y: 80, width: 50, height: 50, type: 'corner' },
    { x: 80, y: 670, width: 50, height: 50, type: 'corner' },
    { x: 670, y: 670, width: 50, height: 50, type: 'corner' },
    // 四边中间的长条障碍物
    { x: 340, y: 120, width: 120, height: 25, type: 'wall' },
    { x: 340, y: 655, width: 120, height: 25, type: 'wall' },
    { x: 120, y: 360, width: 25, height: 80, type: 'wall-v' },
    { x: 655, y: 360, width: 25, height: 80, type: 'wall-v' },
];

let gameState = 'mode-selection';
let gameMode = null; // '1v1' or 'battle-royale'
let player1Type = null;
let player2Type = null;
let lastTime = 0;
let gameTime = 0;

let player1 = null;
let player2 = null;
let players = []; // 混战模式用
let hitEffects = [];

let selectedBallTypes = []; // 混战模式已选择的球类型

// 加速区域相关
const BOOST_INTERVAL = 8; // 每8秒生成一个加速区
const BOOST_RADIUS = 40;   // 加速区半径（小一点）
const BOOST_DURATION = 10;  // 加速区存在时间（秒）
const MAX_BOOST_MULTIPLIER = 2; // 速度最大加成倍数
let boostZone = null;      // 当前加速区 { x, y, appearTime }
let lastBoostTime = 0;     // 上次生成加速区的时间

// 小球类定义
class Ball {
    constructor(x, y, type, color, isPlayer1) {
        this.x = x;
        this.y = y;
        this.type = type;
        this.color = color;
        this.isPlayer1 = isPlayer1;
        this.hp = type === 'sword' ? SWORD_HP : (type === 'archer' ? ARCHER_HP : (type === 'mage' ? MAGE_HP : SCYTHE_HP));
        this.maxHp = this.hp;
        this.vx = 0;
        this.vy = 0;
        this.speedMultiplier = 1;
        this.boostMultiplier = 1; // 加速区加成
        this.totalDamage = 0; // 累计伤害

        // 根据游戏模式设置伤害值
        const isBattleRoyale = gameMode === 'battle-royale';

        // 类型专属属性初始化
        if (type === 'sword') {
            this.blades = [];
            const swordDamage = isBattleRoyale ? SWORD_DAMAGE_BATTLE : SWORD_DAMAGE_1V1;
            for (let i = 0; i < 3; i++) {
                this.blades.push({
                    angle: (Math.PI * 2 / 3) * i,
                    radius: 40,
                    damage: swordDamage,
                    size: 15
                });
            }
            this.bladeSpeed = 3;
            this.bladeCooldown = 0;
            this.bladeLastHitTime = 0; // 使用时间戳
        } else if (type === 'archer') {
            this.arrows = [];
            this.shootInterval = 1;
            this.minInterval = 0.2;
            this.baseDamage = isBattleRoyale ? ARCHER_DAMAGE_BATTLE : ARCHER_DAMAGE_1V1;
            this.arrowSpeed = 400;
            this.speedUpTimer = 0;
            this.shootTimer = 0;
        } else if (type === 'mage') {
            this.fireballs = [];
            this.shootInterval = 2.0;
            this.baseDamage = isBattleRoyale ? MAGE_DAMAGE_BATTLE : MAGE_DAMAGE_1V1;
            this.fireballSpeed = 250;
            this.nextFireballCount = 3;
            this.fireballCooldown = 0;
            this.fireballHitCooldown = 0; // 混战模式用：每轮攻击命中冷却
        } else if (type === 'scythe') {
            this.scythe = {
                angle: 0,
                radius: 65,
                damage: 1,
                size: 22
            };
            this.scytheCooldown = 0;
            this.scytheLastHitTime = 0;
            this.bleedCooldown = 0;
            this.bleedDamage = 1;
            this.bleedInterval = 1;
            this.minBleedInterval = 0.5;
            this.targetBleedTimers = {};
            this.scytheSpeed = 4;
            this.scytheSpeedMultiplier = 1;
            this.speedUpTimer = 0;
            this.bleedSpeedUpTimer = 0;
        }
    }

    initVelocity() {
        const angle = Math.random() * Math.PI * 2;
        if (this.isPlayer1) {
            this.vx = Math.cos(angle) * BALL_SPEED;
            this.vy = Math.sin(angle) * BALL_SPEED;
        } else {
            const angle2 = Math.random() * Math.PI * 2;
            this.vx = Math.cos(angle2) * BALL_SPEED;
            this.vy = Math.sin(angle2) * BALL_SPEED;
        }
    }

    update(dt) {
        // 速度随时间对数增长（混战模式不加速）
        const speedMult = gameMode === 'battle-royale'
            ? 1
            : 1 + Math.log(1 + gameTime * 0.15) * (MAX_SPEED_MULTIPLIER - 1) / Math.log(1 + 20 * 0.15);

        // 最终速度 = 基础速度 * 时间加成 * 加速区加成
        const finalSpeedMult = speedMult * this.boostMultiplier;
        this.x += this.vx * finalSpeedMult * dt;
        this.y += this.vy * finalSpeedMult * dt;

        // 墙壁碰撞检测
        const leftBound = currentBounds.x + WALL_THICKNESS;
        const rightBound = currentBounds.x + currentBounds.width - WALL_THICKNESS;
        const topBound = currentBounds.y + WALL_THICKNESS;
        const bottomBound = currentBounds.y + currentBounds.height - WALL_THICKNESS;

        if (this.x - BALL_RADIUS < leftBound) {
            this.x = leftBound + BALL_RADIUS;
            this.vx = Math.abs(this.vx);
        }
        if (this.x + BALL_RADIUS > rightBound) {
            this.x = rightBound - BALL_RADIUS;
            this.vx = -Math.abs(this.vx);
        }
        if (this.y - BALL_RADIUS < topBound) {
            this.y = topBound + BALL_RADIUS;
            this.vy = Math.abs(this.vy);
        }
        if (this.y + BALL_RADIUS > bottomBound) {
            this.y = bottomBound - BALL_RADIUS;
            this.vy = -Math.abs(this.vy);
        }

        // 类型专属更新逻辑
        if (this.type === 'sword') {
            if (this.bladeCooldown > 0) {
                this.bladeCooldown -= dt;
            }
            for (let blade of this.blades) {
                blade.radius += 2 * dt;
                blade.angle += this.bladeSpeed * dt;
            }
        } else if (this.type === 'archer') {
            this.speedUpTimer += dt;
            if (this.speedUpTimer >= 3) {
                this.speedUpTimer = 0;
                this.shootInterval = Math.max(this.minInterval, this.shootInterval * 0.8);
                this.speedMultiplier += 0.2;
            }

            this.shootTimer += dt;
            if (this.shootTimer >= this.shootInterval) {
                this.shootTimer = 0;
                this.shootArrow();
            }

            for (let i = this.arrows.length - 1; i >= 0; i--) {
                const arrow = this.arrows[i];
                arrow.x += arrow.vx * dt;
                arrow.y += arrow.vy * dt;
                // 混战模式：检测画布边界，1v1模式：检测场地边界
                const leftBound = gameMode === 'battle-royale' ? WALL_THICKNESS : currentBounds.x;
                const rightBound = gameMode === 'battle-royale' ? canvas.width - WALL_THICKNESS : currentBounds.x + currentBounds.width;
                const topBound = gameMode === 'battle-royale' ? WALL_THICKNESS : currentBounds.y;
                const bottomBound = gameMode === 'battle-royale' ? canvas.height - WALL_THICKNESS : currentBounds.y + currentBounds.height;

                if (arrow.x < leftBound || arrow.x > rightBound ||
                    arrow.y < topBound || arrow.y > bottomBound) {
                    this.arrows.splice(i, 1);
                }
            }
        } else if (this.type === 'mage') {
            // 混战模式削弱攻速增长（上限1.5），1v1模式正常增长
            if (gameMode === 'battle-royale') {
                this.speedMultiplier = Math.min(1.5, this.speedMultiplier + 0.02 * dt);
            } else {
                this.speedMultiplier += 0.1 * dt;
            }

            this.fireballCooldown -= dt;
            if (this.fireballCooldown <= 0) {
                this.shootFireballs();
                this.fireballCooldown = Math.max(0.1, this.shootInterval / this.speedMultiplier);
            }

            for (let i = this.fireballs.length - 1; i >= 0; i--) {
                const fb = this.fireballs[i];

                fb.x += fb.vx * this.speedMultiplier * dt;
                fb.y += fb.vy * this.speedMultiplier * dt;

                const leftBound = gameMode === 'battle-royale' ? WALL_THICKNESS : currentBounds.x;
                const rightBound = gameMode === 'battle-royale' ? canvas.width - WALL_THICKNESS : currentBounds.x + currentBounds.width;
                const topBound = gameMode === 'battle-royale' ? WALL_THICKNESS : currentBounds.y;
                const bottomBound = gameMode === 'battle-royale' ? canvas.height - WALL_THICKNESS : currentBounds.y + currentBounds.height;

                if (fb.x < leftBound || fb.x > rightBound ||
                    fb.y < topBound || fb.y > bottomBound) {
                    this.fireballs.splice(i, 1);
                }
            }
        } else if (this.type === 'scythe') {
            this.speedUpTimer += dt;
            if (this.speedUpTimer >= 3) {
                this.speedUpTimer = 0;
                this.scytheSpeedMultiplier += 0.15;
            }

            this.bleedSpeedUpTimer += dt;
            if (this.bleedSpeedUpTimer >= 4) {
                this.bleedSpeedUpTimer = 0;
                this.bleedInterval = Math.max(this.minBleedInterval, this.bleedInterval - 0.1);
            }

            this.scythe.angle += this.scytheSpeed * this.scytheSpeedMultiplier * dt;

            this.scytheCooldown -= dt;

            if (this.bleedCooldown > 0) {
                this.bleedCooldown -= dt;
            } else {
                for (let targetId in this.targetBleedTimers) {
                    const target = targetId === 'player1' ? player1 : player2;
                    if (target && this.targetBleedTimers[targetId] > 0) {
                        const damage = this.bleedDamage;
                        target.hp = Math.max(0, target.hp - damage);
                        this.totalDamage += damage; // 累计伤害（流血）
                        createHitEffect(target.x, target.y);
                        this.targetBleedTimers[targetId] -= 1;
                        if (this.targetBleedTimers[targetId] <= 0) {
                            delete this.targetBleedTimers[targetId];
                        }
                    }
                }
                this.bleedCooldown = this.bleedInterval;
            }
        }
    }

    shootArrow() {
        const target = this.findNearestEnemy();
        if (!target) return;

        const dx = target.x - this.x;
        const dy = target.y - this.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const vx = (dx / dist) * this.arrowSpeed;
        const vy = (dy / dist) * this.arrowSpeed;

        this.arrows.push({
            x: this.x,
            y: this.y,
            vx: vx,
            vy: vy,
            damage: this.baseDamage
        });
    }

    findNearestEnemy() {
        if (gameMode === 'battle-royale') {
            let nearest = null;
            let minDist = Infinity;
            for (let p of players) {
                if (p === this || p.hp <= 0) continue;
                const dx = p.x - this.x;
                const dy = p.y - this.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                if (dist < minDist) {
                    minDist = dist;
                    nearest = p;
                }
            }
            return nearest;
        } else {
            return this.isPlayer1 ? player2 : player1;
        }
    }

    shootFireballs() {
        const target = this.findNearestEnemy();
        if (!target) return;

        const count = this.nextFireballCount;
        const baseAngle = Math.atan2(target.y - this.y, target.x - this.x);

        for (let i = 0; i < count; i++) {
            const spreadAngle = (i - (count - 1) / 2) * 0.3;
            const angle = baseAngle + spreadAngle;
            const vx = Math.cos(angle) * this.fireballSpeed;
            const vy = Math.sin(angle) * this.fireballSpeed;

            this.fireballs.push({
                x: this.x,
                y: this.y,
                vx: vx,
                vy: vy,
                damage: this.baseDamage,
                size: 10
            });
        }
    }

    getBladePositions() {
        if (this.type !== 'sword') return [];
        return this.blades.map(blade => ({
            x: this.x + Math.cos(blade.angle) * blade.radius,
            y: this.y + Math.sin(blade.angle) * blade.radius,
            angle: blade.angle,
            size: blade.size
        }));
    }

    getScythePosition() {
        if (this.type !== 'scythe') return null;
        return {
            x: this.x + Math.cos(this.scythe.angle) * this.scythe.radius,
            y: this.y + Math.sin(this.scythe.angle) * this.scythe.radius,
            angle: this.scythe.angle,
            size: this.scythe.size
        };
    }

    draw() {
        // 绘制小球
        ctx.beginPath();
        ctx.arc(this.x, this.y, BALL_RADIUS, 0, Math.PI * 2);
        ctx.fillStyle = this.color;
        ctx.fill();
        ctx.closePath();

        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 3;
        ctx.stroke();

        // 类型专属绘制
        if (this.type === 'sword') {
            const blades = this.getBladePositions();
            for (let blade of blades) {
                ctx.save();
                ctx.translate(blade.x, blade.y);
                ctx.rotate(blade.angle + Math.PI / 2);

                // 剑身光芒
                const glowGradient = ctx.createRadialGradient(0, 0, 0, 0, 0, blade.size * 1.3);
                glowGradient.addColorStop(0, 'rgba(255, 215, 0, 0.3)');
                glowGradient.addColorStop(0.5, 'rgba(255, 180, 0, 0.1)');
                glowGradient.addColorStop(1, 'rgba(255, 150, 0, 0)');
                ctx.beginPath();
                ctx.arc(0, 0, blade.size * 1.3, 0, Math.PI * 2);
                ctx.fillStyle = glowGradient;
                ctx.fill();

                // 剑身（勇者圣剑）
                const bladeGradient = ctx.createLinearGradient(-3, 0, 3, 0);
                bladeGradient.addColorStop(0, '#e8e8e8');
                bladeGradient.addColorStop(0.3, '#ffffff');
                bladeGradient.addColorStop(0.5, '#f5f5f5');
                bladeGradient.addColorStop(0.7, '#d0d0d0');
                bladeGradient.addColorStop(1, '#b0b0b0');

                ctx.beginPath();
                ctx.moveTo(0, -blade.size);
                ctx.lineTo(4, -blade.size * 0.6);
                ctx.lineTo(3, blade.size * 0.1);
                ctx.lineTo(0, blade.size * 0.2);
                ctx.lineTo(-3, blade.size * 0.1);
                ctx.lineTo(-4, -blade.size * 0.6);
                ctx.closePath();
                ctx.fillStyle = bladeGradient;
                ctx.fill();
                ctx.strokeStyle = '#c0c0c0';
                ctx.lineWidth = 1;
                ctx.stroke();

                // 剑身血槽
                ctx.beginPath();
                ctx.moveTo(0, -blade.size * 0.5);
                ctx.lineTo(0, blade.size * 0.15);
                ctx.strokeStyle = '#888888';
                ctx.lineWidth = 1.5;
                ctx.stroke();

                // 剑格（护手）
                ctx.beginPath();
                ctx.ellipse(0, 0, 10, 4, 0, 0, Math.PI * 2);
                const guardGradient = ctx.createLinearGradient(-10, 0, 10, 0);
                guardGradient.addColorStop(0, '#ffd700');
                guardGradient.addColorStop(0.5, '#ffec8b');
                guardGradient.addColorStop(1, '#daa520');
                ctx.fillStyle = guardGradient;
                ctx.fill();
                ctx.strokeStyle = '#b8860b';
                ctx.lineWidth = 1.5;
                ctx.stroke();

                // 剑格装饰点
                ctx.beginPath();
                ctx.arc(-5, 0, 2, 0, Math.PI * 2);
                ctx.arc(5, 0, 2, 0, Math.PI * 2);
                ctx.fillStyle = '#ff4444';
                ctx.fill();

                // 剑柄
                ctx.beginPath();
                ctx.moveTo(-3, 0);
                ctx.lineTo(-3, blade.size * 0.35);
                ctx.lineTo(0, blade.size * 0.4);
                ctx.lineTo(3, blade.size * 0.35);
                ctx.lineTo(3, 0);
                ctx.closePath();
                const handleGradient = ctx.createLinearGradient(-3, 0, 3, 0);
                handleGradient.addColorStop(0, '#4a3728');
                handleGradient.addColorStop(0.5, '#6b4423');
                handleGradient.addColorStop(1, '#3d2817');
                ctx.fillStyle = handleGradient;
                ctx.fill();
                ctx.strokeStyle = '#2d1810';
                ctx.lineWidth = 1;
                ctx.stroke();

                // 剑柄缠绕
                ctx.beginPath();
                for (let i = 0; i < 4; i++) {
                    const y = 5 + i * 6;
                    ctx.moveTo(-2.5, y);
                    ctx.lineTo(2.5, y);
                }
                ctx.strokeStyle = '#8b7355';
                ctx.lineWidth = 1.5;
                ctx.stroke();

                // 剑柄末端圆头
                ctx.beginPath();
                ctx.arc(0, blade.size * 0.4, 4, 0, Math.PI * 2);
                ctx.fillStyle = '#ffd700';
                ctx.fill();
                ctx.strokeStyle = '#b8860b';
                ctx.lineWidth = 1;
                ctx.stroke();

                ctx.restore();
            }
        } else if (this.type === 'scythe') {
            const scythe = this.getScythePosition();
            if (scythe) {
                ctx.save();
                ctx.translate(scythe.x, scythe.y);
                ctx.rotate(scythe.angle + Math.PI / 2);

                // 死亡光芒效果
                const glowGradient = ctx.createRadialGradient(0, 0, 0, 0, -scythe.size * 0.3, scythe.size * 1.5);
                glowGradient.addColorStop(0, 'rgba(75, 0, 130, 0.4)');
                glowGradient.addColorStop(0.5, 'rgba(138, 43, 226, 0.2)');
                glowGradient.addColorStop(1, 'rgba(0, 0, 0, 0)');
                ctx.beginPath();
                ctx.arc(-scythe.size * 0.2, 0, scythe.size * 1.5, 0, Math.PI * 2);
                ctx.fillStyle = glowGradient;
                ctx.fill();

                // 镰刀柄
                ctx.beginPath();
                ctx.moveTo(-scythe.size * 0.3, scythe.size * 0.8);
                ctx.lineTo(-scythe.size * 0.3, -scythe.size * 0.5);
                ctx.strokeStyle = '#4a4a4a';
                ctx.lineWidth = 4;
                ctx.stroke();
                ctx.strokeStyle = '#6b6b6b';
                ctx.lineWidth = 2;
                ctx.stroke();

                // 死神镰刀大刀刃
                ctx.beginPath();
                ctx.moveTo(-scythe.size * 0.3, -scythe.size * 0.5);
                ctx.quadraticCurveTo(
                    scythe.size * 1.2, -scythe.size * 0.8,
                    scythe.size * 1.5, scythe.size * 0.3
                );
                ctx.quadraticCurveTo(
                    scythe.size * 0.8, scythe.size * 0.1,
                    scythe.size * 0.3, scythe.size * 0.5
                );
                ctx.quadraticCurveTo(
                    scythe.size * 0.1, scythe.size * 0.3,
                    -scythe.size * 0.3, -scythe.size * 0.2
                );
                ctx.closePath();

                const bladeGradient = ctx.createLinearGradient(-scythe.size * 0.3, 0, scythe.size * 1.5, 0);
                bladeGradient.addColorStop(0, '#2c2c54');
                bladeGradient.addColorStop(0.3, '#4a4a8a');
                bladeGradient.addColorStop(0.6, '#6a5acd');
                bladeGradient.addColorStop(1, '#9370db');
                ctx.fillStyle = bladeGradient;
                ctx.fill();
                ctx.strokeStyle = '#e8e8ff';
                ctx.lineWidth = 2;
                ctx.stroke();

                // 刀刃上的锯齿
                ctx.beginPath();
                for (let i = 0; i < 5; i++) {
                    const t = i / 5;
                    const x = scythe.size * 0.3 + t * scythe.size * 1.0;
                    const y = scythe.size * 0.5 - t * scythe.size * 0.4;
                    ctx.moveTo(x, y);
                    ctx.lineTo(x + 5, y - 8);
                }
                ctx.strokeStyle = '#c0c0ff';
                ctx.lineWidth = 1.5;
                ctx.stroke();

                // 握柄装饰
                ctx.beginPath();
                ctx.arc(-scythe.size * 0.3, scythe.size * 0.7, 5, 0, Math.PI * 2);
                ctx.fillStyle = '#ffd700';
                ctx.fill();
                ctx.strokeStyle = '#b8860b';
                ctx.lineWidth = 1;
                ctx.stroke();

                ctx.restore();
            }
        } else if (this.type === 'mage') {
            ctx.save();
            const gradient = ctx.createRadialGradient(this.x, this.y, BALL_RADIUS, this.x, this.y, BALL_RADIUS + 15);
            gradient.addColorStop(0, 'rgba(255, 100, 0, 0.4)');
            gradient.addColorStop(1, 'rgba(255, 50, 0, 0)');
            ctx.beginPath();
            ctx.arc(this.x, this.y, BALL_RADIUS + 15, 0, Math.PI * 2);
            ctx.fillStyle = gradient;
            ctx.fill();
            ctx.restore();

            for (let fb of this.fireballs) {
                ctx.save();
                ctx.translate(fb.x, fb.y);

                const glowGradient = ctx.createRadialGradient(0, 0, 0, 0, 0, fb.size * 2.5);
                glowGradient.addColorStop(0, 'rgba(255, 100, 0, 0.6)');
                glowGradient.addColorStop(0.5, 'rgba(255, 50, 0, 0.3)');
                glowGradient.addColorStop(1, 'rgba(255, 0, 0, 0)');
                ctx.beginPath();
                ctx.arc(0, 0, fb.size * 2.5, 0, Math.PI * 2);
                ctx.fillStyle = glowGradient;
                ctx.fill();

                const coreGradient = ctx.createRadialGradient(0, -fb.size * 0.3, 0, 0, 0, fb.size);
                coreGradient.addColorStop(0, '#ffffff');
                coreGradient.addColorStop(0.2, '#ffff00');
                coreGradient.addColorStop(0.5, '#ff8c00');
                coreGradient.addColorStop(1, '#ff0000');
                ctx.beginPath();
                ctx.arc(0, 0, fb.size, 0, Math.PI * 2);
                ctx.fillStyle = coreGradient;
                ctx.fill();

                ctx.strokeStyle = '#ff6600';
                ctx.lineWidth = 2;
                ctx.stroke();

                for (let i = 0; i < 3; i++) {
                    const tailAngle = Math.atan2(fb.vy, fb.vx) + Math.PI + (i - 1) * 0.4;
                    const tailX = Math.cos(tailAngle) * fb.size * 0.8;
                    const tailY = Math.sin(tailAngle) * fb.size * 0.8;
                    const tailSize = fb.size * (0.6 - i * 0.15);
                    const tailAlpha = 0.7 - i * 0.2;

                    const tailGradient = ctx.createRadialGradient(tailX, tailY, 0, tailX, tailY, tailSize);
                    tailGradient.addColorStop(0, `rgba(255, 200, 0, ${tailAlpha})`);
                    tailGradient.addColorStop(1, `rgba(255, 100, 0, 0)`);
                    ctx.beginPath();
                    ctx.arc(tailX, tailY, tailSize, 0, Math.PI * 2);
                    ctx.fillStyle = tailGradient;
                    ctx.fill();
                }

                ctx.restore();
            }
        } else if (this.type === 'archer') {
            for (let arrow of this.arrows) {
                ctx.save();
                ctx.translate(arrow.x, arrow.y);
                const angle = Math.atan2(arrow.vy, arrow.vx);
                ctx.rotate(angle);

                // 箭矢光芒
                const glowGradient = ctx.createRadialGradient(12, 0, 0, 12, 0, 20);
                glowGradient.addColorStop(0, 'rgba(78, 205, 196, 0.4)');
                glowGradient.addColorStop(1, 'rgba(78, 205, 196, 0)');
                ctx.beginPath();
                ctx.arc(12, 0, 20, 0, Math.PI * 2);
                ctx.fillStyle = glowGradient;
                ctx.fill();

                // 箭头
                ctx.beginPath();
                ctx.moveTo(18, 0);
                ctx.lineTo(8, 4);
                ctx.lineTo(10, 0);
                ctx.lineTo(8, -4);
                ctx.closePath();
                const arrowHeadGradient = ctx.createLinearGradient(8, 0, 18, 0);
                arrowHeadGradient.addColorStop(0, '#c0c0c0');
                arrowHeadGradient.addColorStop(0.5, '#ffffff');
                arrowHeadGradient.addColorStop(1, '#a0a0a0');
                ctx.fillStyle = arrowHeadGradient;
                ctx.fill();
                ctx.strokeStyle = '#707070';
                ctx.lineWidth = 1;
                ctx.stroke();

                // 箭杆
                ctx.beginPath();
                ctx.moveTo(8, 2);
                ctx.lineTo(-15, 2);
                ctx.lineTo(-15, -2);
                ctx.lineTo(8, -2);
                ctx.closePath();
                const shaftGradient = ctx.createLinearGradient(0, -2, 0, 2);
                shaftGradient.addColorStop(0, '#deb887');
                shaftGradient.addColorStop(0.5, '#f5deb3');
                shaftGradient.addColorStop(1, '#d2b48c');
                ctx.fillStyle = shaftGradient;
                ctx.fill();
                ctx.strokeStyle = '#8b7355';
                ctx.lineWidth = 0.5;
                ctx.stroke();

                // 箭羽（左边）
                ctx.beginPath();
                ctx.moveTo(-10, 2);
                ctx.lineTo(-15, 6);
                ctx.lineTo(-18, 2);
                ctx.lineTo(-15, -2);
                ctx.lineTo(-10, -2);
                ctx.closePath();
                ctx.fillStyle = '#4ecdc4';
                ctx.fill();
                ctx.strokeStyle = '#2e8b82';
                ctx.lineWidth = 0.5;
                ctx.stroke();

                // 箭羽（右边）
                ctx.beginPath();
                ctx.moveTo(-10, -2);
                ctx.lineTo(-15, -6);
                ctx.lineTo(-18, -2);
                ctx.closePath();
                ctx.fillStyle = '#4ecdc4';
                ctx.fill();
                ctx.strokeStyle = '#2e8b82';
                ctx.lineWidth = 0.5;
                ctx.stroke();

                // 箭尾装饰
                ctx.beginPath();
                ctx.moveTo(-15, 0);
                ctx.lineTo(-20, 3);
                ctx.lineTo(-20, -3);
                ctx.closePath();
                ctx.fillStyle = '#ff6b6b';
                ctx.fill();
                ctx.strokeStyle = '#cc5555';
                ctx.lineWidth = 0.5;
                ctx.stroke();

                ctx.restore();
            }
        }

        // 绘制血条
        const hpBarWidth = 60;
        const hpBarHeight = 8;
        const hpPercent = this.hp / this.maxHp;

        ctx.fillStyle = '#333';
        ctx.fillRect(this.x - hpBarWidth / 2, this.y - BALL_RADIUS - 20, hpBarWidth, hpBarHeight);

        ctx.fillStyle = hpPercent > 0.5 ? '#4ade80' : hpPercent > 0.25 ? '#fbbf24' : '#ef4444';
        ctx.fillRect(this.x - hpBarWidth / 2, this.y - BALL_RADIUS - 20, hpBarWidth * hpPercent, hpBarHeight);

        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1;
        ctx.strokeRect(this.x - hpBarWidth / 2, this.y - BALL_RADIUS - 20, hpBarWidth, hpBarHeight);
    }
}

// 碰撞检测相关函数 - 弹性碰撞（动量守恒）
function checkBallCollision() {
    if (!player1 || !player2) return;

    const dx = player2.x - player1.x;
    const dy = player2.y - player1.y;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const minDist = BALL_RADIUS * 2;

    if (dist < minDist && dist > 0.001) {
        // 法向量
        const nx = dx / dist;
        const ny = dy / dist;

        // 相对速度在法向上的分量
        const dvx = player1.vx - player2.vx;
        const dvy = player1.vy - player2.vy;
        const dvn = dvx * nx + dvy * ny;

        // 只有在接近时才处理碰撞
        if (dvn > 0) {
            // 弹性碰撞：交换法向速度分量（动量守恒，无能量损失）
            player1.vx -= dvn * nx;
            player1.vy -= dvn * ny;
            player2.vx += dvn * nx;
            player2.vy += dvn * ny;

            // 分离重叠
            const overlap = (minDist - dist) / 2 + 1;
            player1.x -= overlap * nx;
            player1.y -= overlap * ny;
            player2.x += overlap * nx;
            player2.y += overlap * ny;
        }
    }
}

function checkBladeCollision() {
    if (!player1 || !player2) return;

    const attacker = player1.type === 'sword' ? player1 : (player2.type === 'sword' ? player2 : null);
    const target = attacker === player1 ? player2 : player1;

    if (!attacker || !target) return;
    if (attacker.bladeCooldown > 0) return;

    const blades = attacker.getBladePositions();
    for (let blade of blades) {
        const dx = target.x - blade.x;
        const dy = target.y - blade.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const hitRange = BALL_RADIUS + (blade.size || 10);

        if (dist < hitRange) {
            const damage = Number(blade.damage) || 15;
            target.hp = Math.max(0, target.hp - damage);
            createHitEffect(blade.x, blade.y);
            attacker.bladeSpeed += 0.3;
            attacker.bladeCooldown = 0.3;
            break;
        }
    }
}

function checkScytheCollision() {
    if (!player1 || !player2) return;

    for (let ball of [player1, player2]) {
        if (ball.type !== 'scythe') continue;

        const target = ball === player1 ? player2 : player1;
        const scythe = ball.getScythePosition();

        if (!scythe) continue;

        const dx = target.x - scythe.x;
        const dy = target.y - scythe.y;
        const dist = Math.sqrt(dx * dx + dy * dy);
        const hitRange = BALL_RADIUS + (scythe.size || 15);

        if (dist < hitRange && ball.scytheCooldown <= 0) {
            ball.scythe.damage += 1;
            ball.bleedDamage += 1;
            target.hp = Math.max(0, target.hp - ball.scythe.damage);
            createHitEffect(scythe.x, scythe.y);

            const targetId = ball === player1 ? 'player2' : 'player1';
            ball.targetBleedTimers[targetId] = 5;
            ball.scytheCooldown = 0.5;
        }
    }
}

function checkArrowCollision() {
    if (!player1 || !player2) return;

    for (let ball of [player1, player2]) {
        if (ball.type !== 'archer') continue;

        const target = ball === player1 ? player2 : player1;

        for (let i = ball.arrows.length - 1; i >= 0; i--) {
            const arrow = ball.arrows[i];
            if (!arrow || !arrow.x || !arrow.y) {
                ball.arrows.splice(i, 1);
                continue;
            }
            const dx = target.x - arrow.x;
            const dy = target.y - arrow.y;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (dist < BALL_RADIUS + 15) {
                const damage = Number(arrow.damage) || 10;
                target.hp = Math.max(0, target.hp - damage);
                ball.totalDamage += damage; // 累计伤害（箭命中）
                createHitEffect(arrow.x, arrow.y);
                ball.arrows.splice(i, 1);
            }
        }
    }
}

function checkFireballCollision() {
    if (!player1 || !player2) return;

    for (let ball of [player1, player2]) {
        if (ball.type !== 'mage') continue;

        const target = ball === player1 ? player2 : player1;

        for (let i = ball.fireballs.length - 1; i >= 0; i--) {
            const fb = ball.fireballs[i];

            if (!fb || !fb.x || !fb.y) {
                ball.fireballs.splice(i, 1);
                continue;
            }
            const dx = target.x - fb.x;
            const dy = target.y - fb.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const fireballRadius = fb.size || 10;

            if (dist < BALL_RADIUS + fireballRadius) {
                const damage = Number(fb.damage) || 5;
                target.hp = Math.max(0, target.hp - damage);
                ball.totalDamage += damage; // 累计伤害（火球命中）
                createHitEffect(fb.x, fb.y);
                ball.fireballs.splice(i, 1);
                ball.nextFireballCount += 1;
            }
        }
    }
}

// 击中效果相关
function createHitEffect(x, y) {
    hitEffects.push({
        x: x,
        y: y,
        radius: 5,
        maxRadius: 30,
        alpha: 1
    });
}

function updateHitEffects(dt) {
    for (let i = hitEffects.length - 1; i >= 0; i--) {
        const effect = hitEffects[i];
        effect.radius += 100 * dt;
        effect.alpha -= 3 * dt;
        if (effect.alpha <= 0) {
            hitEffects.splice(i, 1);
        }
    }
}

function drawHitEffects() {
    for (let effect of hitEffects) {
        ctx.beginPath();
        ctx.arc(effect.x, effect.y, effect.radius, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(255, 255, 255, ${effect.alpha})`;
        ctx.lineWidth = 2;
        ctx.stroke();
        ctx.closePath();
    }
}

// UI更新函数
function updateUI() {
    const gameInfo = document.getElementById('game-info');

    if (gameMode === 'battle-royale') {
        // 混战模式：显示所有玩家信息
        let html = '';
        for (let i = 0; i < players.length; i++) {
            const p = players[i];
            const hp = !isNaN(p.hp) ? Math.max(0, p.hp).toFixed(0) : '0';
            const typeName = getBallTypeName(p.type);
            const ownerLabel = p.isPlayer1 ? '(你)' : '';

            let statLabel = '';
            if (p.type === 'archer') {
                statLabel = `攻速: ${p.speedMultiplier.toFixed(1)}x`;
            } else if (p.type === 'sword') {
                statLabel = `转速: ${p.bladeSpeed.toFixed(1)}`;
            } else if (p.type === 'scythe') {
                statLabel = `转速: ${(p.scytheSpeed * p.scytheSpeedMultiplier).toFixed(1)}`;
            } else if (p.type === 'mage') {
                statLabel = `火球: ${p.nextFireballCount}`;
            }

            const borderColor = p.color;
            const totalDmg = p.totalDamage ? p.totalDamage.toFixed(0) : '0';
            html += `
                <div class="player-info" style="border-color: ${borderColor}">
                    <div class="player-name" style="color: ${borderColor}">${typeName}${ownerLabel}</div>
                    <div class="player-hp">生命: ${hp}</div>
                    <div class="player-stat">${statLabel}</div>
                    <div class="player-damage">伤害: ${totalDmg}</div>
                </div>
            `;
        }
        gameInfo.innerHTML = html;
    } else {
        // 1v1模式
        const p1Hp = (player1 && !isNaN(player1.hp)) ? Math.max(0, player1.hp) : MAX_HP;
        const p2Hp = (player2 && !isNaN(player2.hp)) ? Math.max(0, player2.hp) : MAX_HP;
        const p1Dmg = player1 ? (player1.totalDamage ? player1.totalDamage.toFixed(0) : '0') : '0';
        const p2Dmg = player2 ? (player2.totalDamage ? player2.totalDamage.toFixed(0) : '0') : '0';

        const p1Stat = player1 ? getPlayerStat(player1) : '';
        const p2Stat = player2 ? getPlayerStat(player2) : '';

        gameInfo.innerHTML = `
            <div class="player-info p1">
                <div class="player-name">${getBallTypeName(player1Type)} (你)</div>
                <div class="player-hp">生命: ${p1Hp.toFixed(0)}</div>
                <div class="player-stat">${p1Stat}</div>
                <div class="player-damage">伤害: ${p1Dmg}</div>
            </div>
            <div class="player-info p2">
                <div class="player-name">${getBallTypeName(player2Type)}</div>
                <div class="player-hp">生命: ${p2Hp.toFixed(0)}</div>
                <div class="player-stat">${p2Stat}</div>
                <div class="player-damage">伤害: ${p2Dmg}</div>
            </div>
        `;
    }
}

function getPlayerStat(ball) {
    if (!ball) return '';
    if (ball.type === 'archer') {
        return `攻速: ${ball.speedMultiplier.toFixed(1)}x`;
    } else if (ball.type === 'sword') {
        return `转速: ${ball.bladeSpeed.toFixed(1)}`;
    } else if (ball.type === 'scythe') {
        return `转速: ${(ball.scytheSpeed * ball.scytheSpeedMultiplier).toFixed(1)}`;
    } else if (ball.type === 'mage') {
        return `火球: ${ball.nextFireballCount}`;
    }
    return '';
}

// 游戏结束检测
function checkGameOver() {
    if (gameMode === 'battle-royale') {
        return checkBattleRoyaleGameOver();
    }

    if (!player1 || !player2) return false;
    const p1Dead = isNaN(player1.hp) || player1.hp <= 0;
    const p2Dead = isNaN(player2.hp) || player2.hp <= 0;
    if (p1Dead) {
        endGame(false);
        return true;
    }
    if (p2Dead) {
        endGame(true);
        return true;
    }
    return false;
}

function endGame(player1Wins) {
    gameState = 'result';
    document.getElementById('game-screen').style.display = 'none';
    const resultScreen = document.getElementById('result-screen');
    resultScreen.style.display = 'block';
    resultScreen.className = player1Wins ? 'p1-wins' : 'p2-wins';
    const winnerType = player1Wins ? player1Type : player2Type;
    const winnerName = getBallTypeName(winnerType);
    document.getElementById('result-text').textContent = `${winnerName}获胜!`;
}

function endBattleRoyaleGame(winner) {
    gameState = 'result';
    document.getElementById('game-screen').style.display = 'none';
    const resultScreen = document.getElementById('result-screen');
    resultScreen.style.display = 'block';
    resultScreen.className = winner.isPlayer1 ? 'p1-wins' : 'p2-wins';
    const winnerName = getBallTypeName(winner.type);
    document.getElementById('result-text').textContent = `${winnerName}获胜!`;
}

// 混战模式碰撞检测 - 球球弹性碰撞（动量守恒）
function checkBattleRoyaleCollisions() {
    for (let i = 0; i < players.length; i++) {
        for (let j = i + 1; j < players.length; j++) {
            const p1 = players[i];
            const p2 = players[j];

            if (p1.hp <= 0 || p2.hp <= 0) continue;

            const dx = p2.x - p1.x;
            const dy = p2.y - p1.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            const minDist = BALL_RADIUS * 2;

            if (dist < minDist && dist > 0.001) {
                // 法向量
                const nx = dx / dist;
                const ny = dy / dist;

                // 相对速度在法向上的分量
                const dvx = p1.vx - p2.vx;
                const dvy = p1.vy - p2.vy;
                const dvn = dvx * nx + dvy * ny;

                // 只有在接近时才处理碰撞
                if (dvn > 0) {
                    // 弹性碰撞：交换法向速度分量（动量守恒，无能量损失）
                    p1.vx -= dvn * nx;
                    p1.vy -= dvn * ny;
                    p2.vx += dvn * nx;
                    p2.vy += dvn * ny;

                    // 分离重叠
                    const overlap = (minDist - dist) / 2 + 1;
                    p1.x -= overlap * nx;
                    p1.y -= overlap * ny;
                    p2.x += overlap * nx;
                    p2.y += overlap * ny;
                }
            }
        }
    }

    // 刀和镰刀碰撞检测 - 复用1v1逻辑，对每对玩家检测
    for (let i = 0; i < players.length; i++) {
        for (let j = i + 1; j < players.length; j++) {
            const p1 = players[i];
            const p2 = players[j];

            // 刀球碰撞
            if (p1.type === 'sword' || p2.type === 'sword') {
                const attacker = p1.type === 'sword' ? p1 : p2;
                const target = p1.type === 'sword' ? p2 : p1;

                // 使用时间戳判断是否在冷却中
                if (gameTime - attacker.bladeLastHitTime < 1.0) continue;

                const blades = attacker.getBladePositions();
                let hitThisFrame = false;
                for (let blade of blades) {
                    const dx = target.x - blade.x;
                    const dy = target.y - blade.y;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    const hitRange = BALL_RADIUS + (blade.size || 10);

                    if (dist < hitRange) {
                        hitThisFrame = true;
                    }
                }

                if (hitThisFrame) {
                    const damage = attacker.blades[0].damage;
                    target.hp = Math.max(0, target.hp - damage);
                    attacker.totalDamage += damage; // 累计伤害
                    createHitEffect(target.x, target.y);
                    attacker.bladeSpeed += 0.3;
                    attacker.bladeLastHitTime = gameTime;
                }
            }

            // 镰刀碰撞
            if (p1.type === 'scythe' || p2.type === 'scythe') {
                const attacker = p1.type === 'scythe' ? p1 : p2;
                const target = p1.type === 'scythe' ? p2 : p1;

                if (gameTime - attacker.scytheLastHitTime < 1.0) continue;

                const scythe = attacker.getScythePosition();
                if (!scythe) continue;

                const dx = target.x - scythe.x;
                const dy = target.y - scythe.y;
                const dist = Math.sqrt(dx * dx + dy * dy);
                const hitRange = BALL_RADIUS + (scythe.size || 15);

                if (dist < hitRange) {
                    attacker.scythe.damage += 1;
                    attacker.bleedDamage += 1;
                    const damage = attacker.scythe.damage;
                    target.hp = Math.max(0, target.hp - damage);
                    attacker.totalDamage += damage; // 累计伤害（碰撞）
                    createHitEffect(scythe.x, scythe.y);

                    const targetId = target.isPlayer1 ? 'player2' : 'player1';
                    attacker.targetBleedTimers[targetId] = 5;
                    attacker.scytheLastHitTime = gameTime;
                }
            }
        }
    }
}

// 混战模式投射物碰撞检测
function checkBattleRoyaleProjectileCollisions() {
    for (let i = 0; i < players.length; i++) {
        const ball = players[i];
        if (ball.type !== 'archer' && ball.type !== 'mage') continue;

        for (let j = 0; j < players.length; j++) {
            if (i === j) continue;
            const target = players[j];

            // 弓箭碰撞
            if (ball.type === 'archer') {
                for (let k = ball.arrows.length - 1; k >= 0; k--) {
                    const arrow = ball.arrows[k];
                    if (!arrow || !arrow.x || !arrow.y) {
                        ball.arrows.splice(k, 1);
                        continue;
                    }
                    const dx = target.x - arrow.x;
                    const dy = target.y - arrow.y;
                    const dist = Math.sqrt(dx * dx + dy * dy);

                    if (dist < BALL_RADIUS + 15) {
                        const damage = arrow.damage || 1;
                        target.hp = Math.max(0, target.hp - damage);
                        ball.totalDamage += damage; // 累计伤害（箭命中）
                        createHitEffect(arrow.x, arrow.y);
                        ball.arrows.splice(k, 1);
                    }
                }
            }

            // 火球碰撞 - 混战模式：每轮攻击命中只+1
            if (ball.type === 'mage') {
                if (ball.fireballHitCooldown > 0) {
                    ball.fireballHitCooldown -= 1/60;
                }
                for (let k = ball.fireballs.length - 1; k >= 0; k--) {
                    const fb = ball.fireballs[k];
                    if (!fb || !fb.x || !fb.y) {
                        ball.fireballs.splice(k, 1);
                        continue;
                    }
                    const dx = target.x - fb.x;
                    const dy = target.y - fb.y;
                    const dist = Math.sqrt(dx * dx + dy * dy);
                    const fireballRadius = fb.size || 10;

                    if (dist < BALL_RADIUS + fireballRadius) {
                        const damage = fb.damage || 1;
                        target.hp = Math.max(0, target.hp - damage);
                        ball.totalDamage += damage; // 累计伤害（火球命中）
                        createHitEffect(fb.x, fb.y);
                        ball.fireballs.splice(k, 1);
                        // 混战模式：每轮攻击命中只+1，而不是每颗火球+1
                        if (ball.fireballHitCooldown <= 0) {
                            ball.nextFireballCount += 1;
                            ball.fireballHitCooldown = 0.5; // 冷却时间
                        }
                    }
                }
            }
        }
    }

    // 处理持续伤害（镰刀）
    for (let ball of players) {
        if (ball.type !== 'scythe') continue;

        if (ball.bleedCooldown > 0) {
            ball.bleedCooldown -= 1/60;
        } else {
            for (let target of players) {
                if (ball === target) continue;
                const targetId = target.isPlayer1 ? 'player2' : 'player1';
                if (ball.targetBleedTimers[targetId] > 0) {
                    const damage = ball.bleedDamage;
                    target.hp = Math.max(0, target.hp - damage);
                    ball.totalDamage += damage; // 累计伤害（流血）
                    createHitEffect(target.x, target.y);
                    ball.targetBleedTimers[targetId] -= 1;
                    if (ball.targetBleedTimers[targetId] <= 0) {
                        delete ball.targetBleedTimers[targetId];
                    }
                }
            }
            ball.bleedCooldown = ball.bleedInterval;
        }
    }
}

// 混战模式游戏结束检测
function checkBattleRoyaleGameOver() {
    const alivePlayers = players.filter(p => p.hp > 0);
    if (alivePlayers.length <= 1) {
        if (alivePlayers.length === 1) {
            endBattleRoyaleGame(alivePlayers[0]);
        } else {
            // 平局
            gameState = 'result';
            document.getElementById('game-screen').style.display = 'none';
            document.getElementById('result-screen').style.display = 'block';
            document.getElementById('result-text').textContent = '平局!';
        }
        return true;
    }
    return false;
}

// 绘制障碍物
function drawObstacles() {
    for (let obs of OBSTACLES) {
        // 根据类型设置颜色和样式
        let color, gradient;
        if (obs.type === 'center') {
            // 中心障碍物 - 金色渐变
            gradient = ctx.createLinearGradient(obs.x, obs.y, obs.x + obs.width, obs.y + obs.height);
            gradient.addColorStop(0, '#ffd700');
            gradient.addColorStop(0.5, '#ffec8b');
            gradient.addColorStop(1, '#daa520');
            ctx.fillStyle = gradient;
        } else if (obs.type === 'corner') {
            // 角落障碍物 - 银白色
            gradient = ctx.createLinearGradient(obs.x, obs.y, obs.x + obs.width, obs.y + obs.height);
            gradient.addColorStop(0, '#c0c0c0');
            gradient.addColorStop(0.5, '#e8e8e8');
            gradient.addColorStop(1, '#909090');
            ctx.fillStyle = gradient;
        } else if (obs.type === 'wall' || obs.type === 'wall-v') {
            // 长条障碍物 - 蓝紫色渐变
            gradient = ctx.createLinearGradient(obs.x, obs.y, obs.x + obs.width, obs.y + obs.height);
            gradient.addColorStop(0, '#4a4a8a');
            gradient.addColorStop(0.5, '#6a5acd');
            gradient.addColorStop(1, '#4a4a8a');
            ctx.fillStyle = gradient;
        } else {
            // 柱子 - 铜色
            gradient = ctx.createLinearGradient(obs.x, obs.y, obs.x + obs.width, obs.y + obs.height);
            gradient.addColorStop(0, '#cd7f32');
            gradient.addColorStop(0.5, '#daa520');
            gradient.addColorStop(1, '#b8860b');
            ctx.fillStyle = gradient;
        }

        // 绘制圆角矩形
        const radius = obs.type === 'pillar' ? 5 : 8;
        ctx.beginPath();
        ctx.roundRect(obs.x, obs.y, obs.width, obs.height, radius);
        ctx.fill();

        // 边框
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 2;
        ctx.stroke();

        // 中心装饰点
        ctx.beginPath();
        ctx.arc(obs.x + obs.width/2, obs.y + obs.height/2, 3, 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.fill();
    }
}

// 更新加速区
function updateBoostZone(dt) {
    // 每8秒生成一个新加速区
    if (!boostZone && gameTime - lastBoostTime >= BOOST_INTERVAL) {
        // 在场地内随机位置生成（避开边缘和障碍物）
        let x, y, valid;
        do {
            x = BOOST_RADIUS + Math.random() * (BATTLE_ROYALE_CANVAS_SIZE - BOOST_RADIUS * 2);
            y = BOOST_RADIUS + Math.random() * (BATTLE_ROYALE_CANVAS_SIZE - BOOST_RADIUS * 2);
            valid = true;
            // 检测是否与障碍物重叠
            for (let obs of OBSTACLES) {
                if (x > obs.x - BOOST_RADIUS && x < obs.x + obs.width + BOOST_RADIUS &&
                    y > obs.y - BOOST_RADIUS && y < obs.y + obs.height + BOOST_RADIUS) {
                    valid = false;
                    break;
                }
            }
        } while (!valid);

        boostZone = { x, y, appearTime: gameTime };
        lastBoostTime = gameTime;
    }

    // 检测加速区是否过期
    if (boostZone && gameTime - boostZone.appearTime >= BOOST_DURATION) {
        boostZone = null;
    }

    // 检测玩家是否进入加速区（只有第一个进入的球能获取）
    if (boostZone) {
        for (let p of players) {
            if (p.hp <= 0) continue;
            const dx = p.x - boostZone.x;
            const dy = p.y - boostZone.y;
            const dist = Math.sqrt(dx * dx + dy * dy);
            if (dist < BALL_RADIUS + BOOST_RADIUS) {
                // 获取加速效果，速度变为2倍（最大上限）
                p.boostMultiplier = MAX_BOOST_MULTIPLIER;
                // 回复20点血量
                p.hp = Math.min(p.hp + 20, p.maxHp);
                // 加速区消失
                boostZone = null;
                break;
            }
        }
    }
}

// 绘制加速区
function drawBoostZone() {
    if (!boostZone) return;

    const elapsed = gameTime - boostZone.appearTime;
    const remaining = BOOST_DURATION - elapsed;

    // 渐变效果：随时间闪烁提示即将消失
    const alpha = remaining < 3 ? 0.3 + 0.4 * Math.sin(elapsed * 10) : 0.5;

    // 绘制加速区光圈
    const gradient = ctx.createRadialGradient(
        boostZone.x, boostZone.y, 0,
        boostZone.x, boostZone.y, BOOST_RADIUS
    );
    gradient.addColorStop(0, `rgba(0, 255, 255, ${alpha})`);
    gradient.addColorStop(0.7, `rgba(0, 255, 255, ${alpha * 0.5})`);
    gradient.addColorStop(1, `rgba(0, 255, 255, 0)`);

    ctx.beginPath();
    ctx.arc(boostZone.x, boostZone.y, BOOST_RADIUS, 0, Math.PI * 2);
    ctx.fillStyle = gradient;
    ctx.fill();

    // 边框
    ctx.strokeStyle = `rgba(0, 255, 255, ${alpha + 0.2})`;
    ctx.lineWidth = 2;
    ctx.stroke();

    // 绘制闪电图标表示加速
    ctx.fillStyle = `rgba(255, 255, 255, ${alpha})`;
    ctx.font = 'bold 16px Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('⚡', boostZone.x, boostZone.y);
}

// 障碍物碰撞检测 - 弹性碰撞，无速度衰减
function checkObstacleCollisions() {
    for (let ball of players) {
        if (ball.hp <= 0) continue;

        for (let obs of OBSTACLES) {
            // 找到球与障碍物最近的点
            const closestX = Math.max(obs.x, Math.min(ball.x, obs.x + obs.width));
            const closestY = Math.max(obs.y, Math.min(ball.y, obs.y + obs.height));

            const dx = ball.x - closestX;
            const dy = ball.y - closestY;
            const dist = Math.sqrt(dx * dx + dy * dy);

            if (dist < BALL_RADIUS && dist > 0.001) {
                // 弹性碰撞，弹开
                const nx = dx / dist;
                const ny = dy / dist;
                const overlap = BALL_RADIUS - dist;

                ball.x += nx * overlap;
                ball.y += ny * overlap;

                // 反弹速度（完全弹性，无衰减）
                const dotProduct = ball.vx * nx + ball.vy * ny;
                ball.vx -= 2 * dotProduct * nx;
                ball.vy -= 2 * dotProduct * ny;
            } else if (dist <= 0.001) {
                // 球在障碍物内部，推出
                ball.x = obs.x + obs.width + BALL_RADIUS + 1;
            }
        }
    }
}

// 投射物与障碍物碰撞检测（混战模式用）
function checkProjectileObstacleCollisions() {
    for (let ball of players) {
        if (ball.hp <= 0) continue;

        // 弓箭碰撞障碍物
        if (ball.type === 'archer') {
            for (let i = ball.arrows.length - 1; i >= 0; i--) {
                const arrow = ball.arrows[i];
                for (let obs of OBSTACLES) {
                    if (arrow.x >= obs.x && arrow.x <= obs.x + obs.width &&
                        arrow.y >= obs.y && arrow.y <= obs.y + obs.height) {
                        ball.arrows.splice(i, 1);
                        createHitEffect(arrow.x, arrow.y);
                        break;
                    }
                }
            }
        }

        // 火球碰撞障碍物
        if (ball.type === 'mage') {
            for (let i = ball.fireballs.length - 1; i >= 0; i--) {
                const fb = ball.fireballs[i];
                for (let obs of OBSTACLES) {
                    if (fb.x >= obs.x && fb.x <= obs.x + obs.width &&
                        fb.y >= obs.y && fb.y <= obs.y + obs.height) {
                        ball.fireballs.splice(i, 1);
                        createHitEffect(fb.x, fb.y);
                        break;
                    }
                }
            }
        }
    }
}

// 游戏主循环
function gameLoop(currentTime) {
    if (gameState !== 'playing') {
        requestAnimationFrame(gameLoop);
        return;
    }

    const dt = Math.min((currentTime - lastTime) / 1000, 0.1);
    lastTime = currentTime;
    gameTime += dt;

    // 更新场地边界（混战模式不缩小）
    if (gameMode === 'battle-royale') {
        currentBounds = { ...BATTLE_ROYALE_BOUNDS };
    } else {
        const shrinkFactor = 1 - Math.log(1 + gameTime * 0.04) * (1 - MIN_BOUNDS_RATIO) / Math.log(1 + 45 * 0.04);
        const clampedFactor = Math.max(MIN_BOUNDS_RATIO, shrinkFactor);
        const newWidth = canvas.width * clampedFactor;
        const newHeight = canvas.height * clampedFactor;
        const offsetX = (canvas.width - newWidth) / 2;
        const offsetY = (canvas.height - newHeight) / 2;
        currentBounds = { x: offsetX, y: offsetY, width: newWidth, height: newHeight };
    }

    // 清空画布
    ctx.fillStyle = '#1a1a2e';
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 绘制危险区域
    ctx.fillStyle = 'rgba(255, 0, 0, 0.2)';
    ctx.fillRect(0, 0, canvas.width, currentBounds.y);
    ctx.fillRect(0, currentBounds.y + currentBounds.height, canvas.width, canvas.height - currentBounds.y - currentBounds.height);
    ctx.fillRect(0, currentBounds.y, currentBounds.x, currentBounds.height);
    ctx.fillRect(currentBounds.x + currentBounds.width, currentBounds.y, canvas.width - currentBounds.x - currentBounds.width, currentBounds.height);

    // 绘制墙壁边界
    ctx.fillStyle = '#fff';
    ctx.fillRect(currentBounds.x, currentBounds.y, currentBounds.width, WALL_THICKNESS);
    ctx.fillRect(currentBounds.x, currentBounds.y + currentBounds.height - WALL_THICKNESS, currentBounds.width, WALL_THICKNESS);
    ctx.fillRect(currentBounds.x, currentBounds.y, WALL_THICKNESS, currentBounds.height);
    ctx.fillRect(currentBounds.x + currentBounds.width - WALL_THICKNESS, currentBounds.y, WALL_THICKNESS, currentBounds.height);

    // 绘制混战模式障碍物
    if (gameMode === 'battle-royale') {
        drawObstacles();
        drawBoostZone();
    }

    // 更新游戏状态
    if (gameMode === 'battle-royale') {
        // 混战模式：过滤掉死亡的玩家
        players = players.filter(p => p.hp > 0);

        // 加速区生成逻辑
        updateBoostZone(dt);

        // 混战模式：更新所有存活玩家
        for (let p of players) {
            p.update(dt);
        }
        // 混战模式障碍物碰撞
        checkObstacleCollisions();
        checkProjectileObstacleCollisions();
        // 混战模式碰撞检测
        checkBattleRoyaleCollisions();
        checkBattleRoyaleProjectileCollisions();
    } else {
        // 1v1模式
        player1.update(dt);
        player2.update(dt);
        checkBallCollision();
        checkBladeCollision();
        checkScytheCollision();
        checkArrowCollision();
        checkFireballCollision();
    }
    updateHitEffects(dt);
    updateUI();

    // 检测游戏结束
    if (!checkGameOver()) {
        if (gameMode === 'battle-royale') {
            for (let p of players) {
                p.draw();
            }
        } else {
            player1.draw();
            player2.draw();
        }
        drawHitEffects();
    }

    requestAnimationFrame(gameLoop);
}

// 游戏控制函数
function selectMode(mode) {
    gameMode = mode;
    selectedBallTypes = [];
    document.getElementById('mode-screen').style.display = 'none';
    document.getElementById('selection-screen').style.display = 'block';

    if (mode === 'battle-royale') {
        // 混战模式：4个球槽位，让用户选择
        document.getElementById('selection-hint').textContent = '选择4个球（自动开始）';
        document.getElementById('player2-panel').style.display = 'none';
    } else {
        document.getElementById('selection-hint').textContent = '玩家1：选择你的球类型';
        document.getElementById('player2-panel').style.display = 'block';
    }
}

function handlePlayer1Select(type) {
    if (gameMode === 'battle-royale') {
        addBallToBattleRoyale(type, true);
    } else {
        selectPlayer1Ball(type);
    }
}

function handlePlayer2Select(type) {
    if (gameMode === 'battle-royale') {
        addBallToBattleRoyale(type, false);
    } else {
        selectPlayer2Ball(type);
    }
}

function addBallToBattleRoyale(type, isPlayer1) {
    if (selectedBallTypes.length >= 4) return;

    selectedBallTypes.push({ type, isPlayer1 });
    highlightSelected('player1-cards', type);

    if (selectedBallTypes.length === 4) {
        setTimeout(() => {
            startBattleRoyaleGame();
        }, 500);
    } else {
        document.getElementById('selection-hint').textContent = `选择第${selectedBallTypes.length + 1}个球（还剩${4 - selectedBallTypes.length}个）`;
    }
}

function selectPlayer1Ball(type) {
    player1Type = type;
    document.getElementById('selection-hint').textContent = '玩家2：选择你的球类型';
    highlightSelected('player1-cards', type);
}

function selectPlayer2Ball(type) {
    if (player1Type === null) return;
    player2Type = type;
    highlightSelected('player2-cards', type);
    if (player1Type && player2Type) {
        setTimeout(() => {
            startGame();
        }, 500);
    }
}

function highlightSelected(containerId, type) {
    const container = document.getElementById(containerId);
    const cards = container.querySelectorAll('.ball-card');
    cards.forEach(card => {
        card.classList.remove('selected');
        if (card.classList.contains(type)) {
            card.classList.add('selected');
        }
    });
}

function getBallTypeName(type) {
    switch(type) {
        case 'sword': return '刀球';
        case 'archer': return '弓箭手球';
        case 'mage': return '魔法球';
        case 'scythe': return '镰刀球';
        default: return '未知';
    }
}

function startGame() {
    if (!player1Type || !player2Type) {
        console.error('错误：未选择双方球类型', player1Type, player2Type);
        return;
    }

    document.getElementById('selection-screen').style.display = 'none';
    document.getElementById('result-screen').style.display = 'none';
    document.getElementById('game-screen').style.display = 'block';

    currentBounds = { ...INITIAL_BOUNDS };

    player1 = new Ball(canvas.width / 2 - 80, canvas.height / 2, player1Type, '#4361ee', true);
    player2 = new Ball(canvas.width / 2 + 80, canvas.height / 2, player2Type, '#f72585', false);

    player1.initVelocity();
    player2.initVelocity();

    hitEffects = [];
    gameState = 'playing';
    lastTime = performance.now();
}

function startBattleRoyaleGame() {
    // 改变画布大小
    canvas.width = BATTLE_ROYALE_CANVAS_SIZE;
    canvas.height = BATTLE_ROYALE_CANVAS_SIZE;

    document.getElementById('selection-screen').style.display = 'none';
    document.getElementById('result-screen').style.display = 'none';
    document.getElementById('game-screen').style.display = 'block';

    currentBounds = { ...BATTLE_ROYALE_BOUNDS };

    players = [];

    // 球颜色数组
    const colors = ['#4361ee', '#f72585', '#4ecdc4', '#ffa500'];

    // 根据选择的类型创建球
    const positions = [
        { x: 100, y: BATTLE_ROYALE_CANVAS_SIZE / 2 },
        { x: BATTLE_ROYALE_CANVAS_SIZE - 100, y: 100 },
        { x: BATTLE_ROYALE_CANVAS_SIZE - 100, y: BATTLE_ROYALE_CANVAS_SIZE - 100 },
        { x: BATTLE_ROYALE_CANVAS_SIZE / 2, y: BATTLE_ROYALE_CANVAS_SIZE / 2 }
    ];

    for (let i = 0; i < 4 && i < selectedBallTypes.length; i++) {
        const { type, isPlayer1 } = selectedBallTypes[i];
        const ball = new Ball(positions[i].x, positions[i].y, type, colors[i], isPlayer1);
        ball.initVelocity();
        players.push(ball);

        if (isPlayer1) {
            player1 = ball;
        }
    }

    hitEffects = [];
    boostZone = null;
    lastBoostTime = 0;
    gameState = 'playing';
    lastTime = performance.now();
}

function restartGame() {
    document.getElementById('mode-screen').style.display = 'block';
    document.getElementById('selection-screen').style.display = 'none';
    document.getElementById('result-screen').style.display = 'none';
    document.getElementById('game-screen').style.display = 'none';
    document.querySelectorAll('.ball-card').forEach(card => card.classList.remove('selected'));
    gameState = 'mode-selection';
    gameMode = null;
    gameTime = 0;
    currentBounds = { ...INITIAL_BOUNDS };
    // 重置画布大小
    canvas.width = 500;
    canvas.height = 500;
    player1 = null;
    player2 = null;
    players = [];
    player1Type = null;
    player2Type = null;
    boostZone = null;
    lastBoostTime = 0;
}

// 启动游戏循环
window.addEventListener('load', () => {
    requestAnimationFrame(gameLoop);
});
