import Phaser from 'phaser';

const SPEED = 200;
const PLAYER_SIZE = 32; // 스프라이트를 대략 이 크기로 맞춤
const CHARACTER_KEYS = ['character1', 'character2', 'character3'] as const;

export class GameScene extends Phaser.Scene {
  private player!: Phaser.GameObjects.Sprite;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd!: { W: Phaser.Input.Keyboard.Key; A: Phaser.Input.Keyboard.Key; S: Phaser.Input.Keyboard.Key; D: Phaser.Input.Keyboard.Key };
  private playerKey!: (typeof CHARACTER_KEYS)[number];

  constructor() {
    super({ key: 'GameScene' });
  }

  preload(): void {
    // project1/images/... 경로를 Vite에서 URL로 로드하도록 명시
    const character1Url = new URL('../images/sprite_sheets/character1.png', import.meta.url).href;
    const character2Url = new URL('../images/sprite_sheets/character2.png', import.meta.url).href;
    const character3Url = new URL('../images/sprite_sheets/character3.png', import.meta.url).href;

    this.load.image(CHARACTER_KEYS[0], character1Url);
    this.load.image(CHARACTER_KEYS[1], character2Url);
    this.load.image(CHARACTER_KEYS[2], character3Url);
  }

  create(): void {
    // 캐릭터 스프라이트를 character{1..3} 중 랜덤으로 선택
    this.playerKey = Phaser.Utils.Array.GetRandom([...CHARACTER_KEYS]) as (typeof CHARACTER_KEYS)[number];
    this.player = this.add.sprite(400, 300, this.playerKey);

    // 원본 이미지 크기에 맞춰 대략 PLAYER_SIZE로 스케일
    const sourceImage = this.textures.get(this.playerKey).getSourceImage() as any;
    const maxDim = Math.max(sourceImage?.width ?? 0, sourceImage?.height ?? 0) || 1;
    this.player.setScale(PLAYER_SIZE / maxDim);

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
  }

  update(_time: number, _delta: number): void {
    let vx = 0;
    let vy = 0;

    if (this.cursors.left.isDown || this.wasd.A.isDown) vx = -1;
    if (this.cursors.right.isDown || this.wasd.D.isDown) vx = 1;
    if (this.cursors.up.isDown || this.wasd.W.isDown) vy = -1;
    if (this.cursors.down.isDown || this.wasd.S.isDown) vy = 1;

    if (vx !== 0 || vy !== 0) {
      const len = Math.sqrt(vx * vx + vy * vy);
      vx /= len;
      vy /= len;
      const dt = (_delta || 16) / 1000; // delta: ms → 초
      this.player.x += vx * SPEED * dt;
      this.player.y += vy * SPEED * dt;
    }

    // 맵 안에만 있도록 클램프
    const halfW = this.player.displayWidth / 2;
    const halfH = this.player.displayHeight / 2;
    this.player.x = Phaser.Math.Clamp(this.player.x, halfW, this.scale.width - halfW);
    this.player.y = Phaser.Math.Clamp(this.player.y, halfH, this.scale.height - halfH);
  }
}
