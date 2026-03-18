import Phaser from 'phaser';
import { io } from 'socket.io-client';

const SPEED = 200;
const SOCKET_SERVER_URL = 'http://localhost:3000';
/** 화면에 보이는 캐릭터 크기(픽셀). 이 값을 바꾸면 캐릭터가 커지거나 작아집니다. */
const CHARACTER_DISPLAY_SIZE = 160;
const CHARACTER_KEYS = ['character1', 'character2', 'character3'] as const;
// 스프라이트 시트: 1행 6열 — 오른쪽(0,1), 앞(2,3), 뒤(4,5). 왼쪽은 오른쪽 flip
// 이미지로 로드 후 create에서 실제 크기로 프레임 나눔 (FRAME_* 는 fallback)
const FRAME_COLS = 6;
const FALLBACK_FRAME_SIZE = 32;

type WalkDir = 'right' | 'down' | 'up';

type ExistingPlayerPayload = {
    userId: string;
    x: number;
    y: number;
    characterKey?: string;
    lastDir?: WalkDir;
    isMoving?: boolean;
    flipX?: boolean;
};
type NewPlayerPayload = ExistingPlayerPayload;
type PlayerMovePayload = {
    userId: string;
    x: number;
    y: number;
    lastDir?: WalkDir;
    isMoving?: boolean;
    flipX?: boolean;
};

export class GameScene extends Phaser.Scene {
    private player!: Phaser.GameObjects.Sprite;
    private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
    private wasd!: {
        W: Phaser.Input.Keyboard.Key;
        A: Phaser.Input.Keyboard.Key;
        S: Phaser.Input.Keyboard.Key;
        D: Phaser.Input.Keyboard.Key;
    };
    private playerKey!: (typeof CHARACTER_KEYS)[number];
    private lastDir: WalkDir = 'down';
    private backgroundKey = 'background1';
    private socket!: ReturnType<typeof io>;
    /** 다른 유저: userId → { 스프라이트, 캐릭터키 } (애니/방향 반영용) */
    private otherPlayers = new Map<string, { sprite: Phaser.GameObjects.Sprite; characterKey: string }>();
    private moveSendInterval = 0;

    constructor() {
        super({ key: 'GameScene' });
    }

    preload(): void {
        // public 폴더 기준으로 로드 (Vite가 그대로 서빙)
        this.load.image(this.backgroundKey, '/images/background/background1.png');
        this.load.image(CHARACTER_KEYS[0], '/images/sprite_sheets/character1.png');
        this.load.image(CHARACTER_KEYS[1], '/images/sprite_sheets/character2.png');
        this.load.image(CHARACTER_KEYS[2], '/images/sprite_sheets/character3.png');
    }

    create(): void {
        const bg = this.add.image(0, 0, this.backgroundKey).setOrigin(0, 0);
        bg.setDisplaySize(this.scale.width, this.scale.height);
        bg.setDepth(-1);

        this.playerKey = Phaser.Utils.Array.GetRandom([...CHARACTER_KEYS]) as (typeof CHARACTER_KEYS)[number];

        // 세 캐릭터 텍스처 모두 1행 6열 프레임 추가 (다른 유저가 어떤 캐릭터든 그릴 수 있도록)
        for (const key of CHARACTER_KEYS) {
            const tex = this.textures.get(key);
            const src = tex.getSourceImage() as HTMLImageElement;
            const w = src?.width ?? 6 * FALLBACK_FRAME_SIZE;
            const h = src?.height ?? FALLBACK_FRAME_SIZE;
            const frameW = Math.floor(w / FRAME_COLS);
            const frameH = h;
            for (let i = 0; i < FRAME_COLS; i++) {
                tex.add(i, 0, i * frameW, 0, frameW, frameH);
            }
        }

        this.player = this.add.sprite(400, 300, this.playerKey, 2);
        this.player.setDepth(1);
        const myTex = this.textures.get(this.playerKey);
        const mySrc = myTex.getSourceImage() as HTMLImageElement;
        const myW = mySrc?.width ?? 6 * FALLBACK_FRAME_SIZE;
        const myH = mySrc?.height ?? FALLBACK_FRAME_SIZE;
        const myFrameSize = Math.max(Math.floor(myW / FRAME_COLS), myH) || 1;
        this.player.setScale(CHARACTER_DISPLAY_SIZE / myFrameSize);

        // 세 캐릭터 모두 걷기 애니메이션 (다른 유저 스프라이트도 동일하게 재생하려면 필요)
        for (const key of CHARACTER_KEYS) {
            this.anims.create({
                key: `${key}-walkRight`,
                frames: this.anims.generateFrameNumbers(key, { start: 0, end: 1 }),
                frameRate: 8,
                repeat: -1,
            });
            this.anims.create({
                key: `${key}-walkDown`,
                frames: this.anims.generateFrameNumbers(key, { start: 2, end: 3 }),
                frameRate: 8,
                repeat: -1,
            });
            this.anims.create({
                key: `${key}-walkUp`,
                frames: this.anims.generateFrameNumbers(key, { start: 4, end: 5 }),
                frameRate: 8,
                repeat: -1,
            });
        }

        // 키보드 입력
        this.cursors = this.input.keyboard!.createCursorKeys();
        this.wasd = {
            W: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.W),
            A: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.A),
            S: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.S),
            D: this.input.keyboard!.addKey(Phaser.Input.Keyboard.KeyCodes.D),
        };

        // 안내 텍스트
        this.add.text(10, 10, '방향키 또는 WASD로 이동', { fontSize: '14px', color: '#fff' });

        // 웹소켓: 서버에 연결 후 방 1 입장
        this.socket = io(SOCKET_SERVER_URL);
        this.socket.on('connect', () => {
            this.socket.emit('joinRoom', { roomId: '1', userId: this.socket.id, characterKey: this.playerKey });
        });
        this.socket.on('connect_error', () => {
            this.add.text(400, 560, '서버 미연결 (npm run server)', { fontSize: '12px', color: '#888' }).setOrigin(0.5);
        });
        this.socket.on('existingPlayers', (players: ExistingPlayerPayload[]) => {
            players.forEach((p) =>
                this.addOtherPlayer(p.userId, p.x, p.y, p.characterKey || 'character1', {
                    lastDir: p.lastDir || 'down',
                    isMoving: p.isMoving ?? false,
                    flipX: p.flipX ?? false,
                })
            );
        });
        this.socket.on('newPlayer', (data: NewPlayerPayload) => {
            this.addOtherPlayer(data.userId, data.x, data.y, data.characterKey || 'character1', {
                lastDir: data.lastDir || 'down',
                isMoving: data.isMoving ?? false,
                flipX: data.flipX ?? false,
            });
        });
        this.socket.on('playerMove', (data: PlayerMovePayload) => {
            const entry = this.otherPlayers.get(data.userId);
            if (entry) {
                entry.sprite.setPosition(data.x, data.y);
                this.applyOtherPlayerState(
                    entry.sprite,
                    entry.characterKey,
                    data.lastDir ?? 'down',
                    data.isMoving ?? false,
                    data.flipX ?? false
                );
            }
        });
        this.socket.on('playerLeft', (data: { userId: string }) => {
            const entry = this.otherPlayers.get(data.userId);
            if (entry) {
                entry.sprite.destroy();
                this.otherPlayers.delete(data.userId);
            }
        });
    }

    private applyOtherPlayerState(
        sprite: Phaser.GameObjects.Sprite,
        characterKey: string,
        lastDir: WalkDir,
        isMoving: boolean,
        flipX: boolean
    ): void {
        sprite.setFlipX(flipX);
        if (isMoving) {
            const animKey = lastDir === 'right' ? `${characterKey}-walkRight` : lastDir === 'down' ? `${characterKey}-walkDown` : `${characterKey}-walkUp`;
            sprite.play(animKey, true);
        } else {
            sprite.stop();
            const standFrame = lastDir === 'right' ? 0 : lastDir === 'down' ? 2 : 4;
            sprite.setFrame(standFrame);
        }
    }

    private addOtherPlayer(
        userId: string,
        x: number,
        y: number,
        characterKey: string,
        state?: { lastDir: WalkDir; isMoving: boolean; flipX: boolean }
    ): void {
        if (this.otherPlayers.has(userId)) return;
        const key = CHARACTER_KEYS.includes(characterKey as (typeof CHARACTER_KEYS)[number]) ? characterKey : 'character1';
        const standFrame = state?.lastDir === 'right' ? 0 : state?.lastDir === 'up' ? 4 : 2;
        const sprite = this.add.sprite(x, y, key, standFrame).setDepth(1);
        const tex = this.textures.get(key);
        const src = tex.getSourceImage() as HTMLImageElement;
        const w = src?.width ?? 6 * FALLBACK_FRAME_SIZE;
        const h = src?.height ?? FALLBACK_FRAME_SIZE;
        const frameW = Math.floor(w / FRAME_COLS);
        const frameH = h;
        const frameSize = Math.max(frameW, frameH) || 1;
        sprite.setScale(CHARACTER_DISPLAY_SIZE / frameSize);
        this.otherPlayers.set(userId, { sprite, characterKey: key });
        if (state) this.applyOtherPlayerState(sprite, key, state.lastDir, state.isMoving, state.flipX);
    }

    update(_time: number, _delta: number): void {
        let vx = 0;
        let vy = 0;

        if (this.cursors.left.isDown || this.wasd.A.isDown) vx = -1;
        if (this.cursors.right.isDown || this.wasd.D.isDown) vx = 1;
        if (this.cursors.up.isDown || this.wasd.W.isDown) vy = -1;
        if (this.cursors.down.isDown || this.wasd.S.isDown) vy = 1;

        const isMoving = vx !== 0 || vy !== 0;

        if (isMoving) {
            const len = Math.sqrt(vx * vx + vy * vy);
            vx /= len;
            vy /= len;
            const dt = (_delta || 16) / 1000;
            this.player.x += vx * SPEED * dt;
            this.player.y += vy * SPEED * dt;

            // 방향 결정: 가로 우선이면 right/left, 아니면 up/down
            if (Math.abs(vx) >= Math.abs(vy)) {
                this.lastDir = 'right';
                this.player.setFlipX(vx < 0);
                this.player.play(`${this.playerKey}-walkRight`, true);
            } else if (vy > 0) {
                this.lastDir = 'down';
                this.player.setFlipX(false);
                this.player.play(`${this.playerKey}-walkDown`, true);
            } else {
                this.lastDir = 'up';
                this.player.setFlipX(false);
                this.player.play(`${this.playerKey}-walkUp`, true);
            }
        } else {
            this.player.stop();
            // 서 있는 프레임: 오른쪽 0, 앞 2, 뒤 4. 왼쪽이었으면 flip 유지
            const standFrame = this.lastDir === 'right' ? 0 : this.lastDir === 'down' ? 2 : 4;
            this.player.setFrame(standFrame);
        }

        const halfW = this.player.displayWidth / 2;
        const halfH = this.player.displayHeight / 2;
        this.player.x = Phaser.Math.Clamp(this.player.x, halfW, this.scale.width - halfW);
        this.player.y = Phaser.Math.Clamp(this.player.y, halfH, this.scale.height - halfH);

        // 내 위치·방향·움직임을 서버로 보내서 상대방 스프라이트도 동일하게 표시 (약 50ms마다)
        this.moveSendInterval += _delta;
        if (this.moveSendInterval >= 50 && this.socket?.connected) {
            this.moveSendInterval = 0;
            this.socket.emit('move', {
                x: this.player.x,
                y: this.player.y,
                lastDir: this.lastDir,
                isMoving,
                flipX: this.player.flipX,
            });
        }
    }
}
