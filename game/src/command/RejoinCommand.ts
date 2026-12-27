import Bafia from '../api/Bafia';
import App from '../App';
import Room from '../screen/Room';
import Command from './Command';

export default class RejoinCommand extends Command {
  constructor(){
    super('rejoin');
  }

  async execute(args: string[]) {
    if(!Bafia.isRoom()) return Bafia.sendMessage('Необходимо находиться в комнате');
    if(Bafia.isGame()) return Bafia.sendMessage('Игра началась');
    const rs = (App.screen as Room);
    
    return rs.manualRejoin();
  }
}