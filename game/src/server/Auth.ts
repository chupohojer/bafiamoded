import PacketDataKeys from "../../../core/src/PacketDataKeys";
import Server from "./Server";
import App from "../App";
import Loading from "../screen/Loading";
import Authorization from '../screen/Authorization'
import MessageBox from "../dialog/MessageBox";
import Dashboard from "../screen/Dashboard";
import MD5 from '../../../core/src/utils/md5'
import fs from "../../../core/src/fs/fs";
import { Profile } from "../../../launcher/src/enums";

function generateRandomToken(length = 32) {
  const hex = '0123456789abcdef';
  let result = '';

  for(let i = 0; i < length; i++) {
    result += hex[Math.floor(Math.random() * hex.length)];
  }

  return result;
}
function tokenHex(nBytes: number): string {
  const bytes = new Uint8Array(nBytes);
  crypto.getRandomValues(bytes);
  return [...bytes].map(b => b.toString(16).padStart(2, "0")).join("");
}

export default class Auth {
  lastAuth?: {
    token: string
    userId: string
  }

  profileVersion = 1;

  constructor(private server: Server) {}

  /** true - добавлен, false - существует */
  async addProfile({ name, email, password, token, userId, playerUserId, photo }: { name?: string, email?: string, password?: string, token?: string, userId?: string, playerUserId?: string, photo?: string }, valid = () => true): Promise<boolean> {
    const profiles = JSON.parse(await fs.readFile(App.getPathProfiles())) as Profile[];
    if (!valid()) return false;

    const existing = profiles.findIndex(e => e.name == name || e.token == token || e.userId == userId || e.playerUserId == playerUserId);
    if(existing != -1) {
      const p = profiles[existing];
      const oldVersion = p.version;
      profiles[existing] = {
        version: this.profileVersion,
        name: name || p.name,
        email,
        password,
        token,
        userId,
        playerUserId: playerUserId || p.playerUserId,
        photo: photo || p.photo
      }
      await fs.writeFile(App.getPathProfiles(), JSON.stringify(profiles));
      return this.profileVersion != oldVersion || !!p.needUpdate;
    }

    profiles.push({
      version: this.profileVersion,
      name: name ?? '',
      email,
      password,
      token,
      userId,
      playerUserId,
      photo
    });

    await fs.writeFile(App.getPathProfiles(), JSON.stringify(profiles));
    return true;
  }

  async auth(auth?: { email?: string, password?: string, token?: string, userId?: string, playerUserId?: string, photo?: string }){
    const socket = this.server.webSocket;
    if (!this.server.currentSocket(socket) || this.server.authenticating === socket) return false;
    const valid = () => App.isAlive && App.server === this.server &&
      this.server.currentSocket(socket) && this.server.authenticating === socket;
    this.server.authenticating = socket;
    try {
      auth = auth || App.config.auth;
      if (!auth) return false;
      if (App.screen.name === 'Loading') (App.screen as Loading).title = 'Авторизация..';
      const data = await this.signIn(auth.email, auth.password, auth.token, auth.userId);
      if (!valid()) return false;
      if (!data) {
        socket.close();
        return false;
      }
      if (data[PacketDataKeys.TYPE] === PacketDataKeys.SIGN_IN_ERROR) {
        const err = data[PacketDataKeys.ERROR];

        if(err == -9){
          await MessageBox(`Капча не пройдена\nКод ошибки: -9`, { title: `ОШИБКА` });
        } else if(err == -8){
          await MessageBox(`Нет данных аккаунта\nКод ошибки: -8`, { title: `ОШИБКА` });
        } else if(err == -7){
          await MessageBox(`Повторите позже\nКод ошибки: -7`, { title: `ОШИБКА` });
        } else if(err == -6){
          await MessageBox(`ошибка_общественного_признака_в_памяти_почты_или_не_проверено\nКод ошибки: -6`, { title: `ОШИБКА` });
        } else if(err == -5){
          await MessageBox(`Ошибка входа в гугл\nКод ошибки: -5`, { title: `ОШИБКА` });
        } else if(err == -4) {
          await MessageBox(`Сессия неактивна\nКод ошибки: -4`, { title: `ОШИБКА` });
        } else if(err == -3) {
          await MessageBox(`Неверный пароль\nКод ошибки: -3`, { title: `ОШИБКА` });
        } else if(err == -1) {
          await MessageBox(`Аккаунт не зарегистрирован\nКод ошибки: -1`, { title: `ОШИБКА` });
        } else if(err == 0) {
          await MessageBox(`Логин и пароль нужны\nКод ошибки: 0`, { title: `ОШИБКА` });
        }
        if (valid()) App.screen = new Authorization();
        return false;
      }
      const user = data[PacketDataKeys.USER_ID];
      const token = user?.[PacketDataKeys.TOKEN];
      const userId = user?.[PacketDataKeys.USER_OBJECT_ID] ?? user?.[PacketDataKeys.OBJECT_ID];
      if (!token || !userId || (auth.userId && String(userId) !== String(auth.userId))) {
        socket.close();
        return false;
      }
      const resume = this.lastAuth?.userId === userId && !(App.screen instanceof Authorization);
      const profile = {name:user[PacketDataKeys.USERNAME], email:auth.email, password:auth.password,
        token, userId, playerUserId:auth.playerUserId ?? '', photo:auth.photo ?? ''};
      const needsUpdate = await this.addProfile(profile, valid);
      if (!valid()) return false;
      if (needsUpdate && this.server.writePacket(PacketDataKeys.ADD_CLIENT_TO_DASHBOARD, {
        [PacketDataKeys.USER_OBJECT_ID]: userId, [PacketDataKeys.TOKEN]: token
      })) {
        const snapshot = await this.server.awaitPacket(PacketDataKeys.DASHBOARD, 5000);
        if (!valid()) return false;
        const du = snapshot?.db?.du;
        if (du) await this.addProfile({...profile, name:du.u, playerUserId:du.puo, photo:du.ph}, valid);
      }
      if (!valid()) return false;
      this.lastAuth = {token, userId};
      App.user.token = token;
      App.user.objectId = userId;
      App.user.bToken = generateRandomToken();
      this.server.roomRecoveryReadySocket = socket;
      this.server.authenticating = undefined;
      if (resume) App.screen.reconnect();
      else App.screen = new Dashboard();
      return true;
    } catch (error) {
      if (valid()) {
        this.server.logger.warn("Не удалось завершить авторизацию");
        socket.close();
      }
      return false;
    } finally {
      if (this.server.authenticating === socket) this.server.authenticating = undefined;
    }
  }

  async signIn(email?: string, password?: string, token?: string, userId?: string){
    const credentials = email && password
      ? { [PacketDataKeys.EMAIL]:email, [PacketDataKeys.PASSWORD]:MD5(password), cpt:'', ds:'browser' }
      : userId && token ? { [PacketDataKeys.OBJECT_ID]:userId, [PacketDataKeys.TOKEN]:token } : null;
    if (!credentials || !this.server.writePacket(PacketDataKeys.SIGN_IN,
      {...credentials, [PacketDataKeys.DEVICE_ID]: tokenHex(8)})) return null;
    return this.server.awaitPacket([PacketDataKeys.USER_SIGN_IN, PacketDataKeys.SIGN_IN_ERROR], 12000);
  }

  async signUp({ email, password }: { email: string, password: string }) {
    // if(!email || !password) return;

    await MessageBox('Регистрация не работает из-за ограничений браузера\nВы можете написать нам @bafiaonlinebot, если нужно зарегистрировать аккаунт', { btnText: 'ЛАДНО', height: 200 });
    return;
    
    let response: Response
    let result: any

    try {
      response = await fetch(`https://api.mafia.dottap.com/user/sign_up`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded;charset=UTF-8'
        },
        body: new URLSearchParams({
          email,
          username: '',
          password: MD5(password),
          deviceId: tokenHex(8),
          lang: 'RUS'
        })
      });
      result = await response.json();
    } catch(e) {
      await MessageBox('Ошибка: ' + e, { title: 'ОШИБКА' });
      return;
    }
    if(result.error){
      if(result.error == 'USING_TEMP_EMAIL'){
        await MessageBox(`Запрещено использовать сервисы для временной регистрации email.\nИспользуйте популярные сервисы, например Gmail, Mail.Ru, Yandex, Yahoo и тд.`);
      } else if(result.error == 'EMAIL_EXISTS'){
        await MessageBox(`Данный email уже зарегистрирован`);
      }
      return;
    }

    if(result[PacketDataKeys.OBJECT_ID]) {
      const userId = result[PacketDataKeys.OBJECT_ID];
      const token = result[PacketDataKeys.TOKEN];

      this.addProfile({
        name: '',
        email,
        password,
        token,
        userId
      });

      App.user.bToken = generateRandomToken();
      App.screen = new Dashboard();
    }
  }
}
