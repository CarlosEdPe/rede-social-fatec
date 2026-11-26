import { one, rows, run, stmt, batch, field, integer, choice, institutional, requireThat, passwordHash, passwordMatches, passwordField, newPassword, randomToken, sha, rotate, redirect, throttle, upload } from './core.js';
import { recoveryCodePage } from './views.js';

export const authPaths = new Set(['/login','/register','/forgot-password','/reset-password','/logout','/password','/confirm-password','/recovery-code']);
export const makeRecoveryCode = () => randomToken().slice(0,32).toUpperCase().match(/.{8}/g).join('-');
export const recoveryHash = code => sha(code.replace(/[-\s]/g,'').toUpperCase());

export async function authAction(c) {
  const path = c.url.pathname;
  if (path === '/register') {
    requireThat(!c.user,403,'Saia da sua conta para fazer um novo cadastro.');
    await throttle(c,'register',5,3600);
    const name=field(c,'name'),email=institutional(c),ra=field(c,'ra',30);
    const course=integer(c,'curso_id'),semester=integer(c,'semestre');
    requireThat(semester<=12,422,'Semestre deve estar entre 1 e 12.');
    const shift=choice(c,'turno',['matutino','vespertino','noturno']),city=field(c,'cidade',100);
    const password=await passwordHash(newPassword(c)),code=makeRecoveryCode();
    requireThat(await one(c,'SELECT id FROM cursos WHERE id=? AND ativo=1',course),422,'Selecione um curso ativo.');
    requireThat(!await one(c,'SELECT id FROM users WHERE email=?',email)&&!await one(c,'SELECT id FROM perfis WHERE ra=?',ra),422,'E-mail ou RA já cadastrado.');
    await batch(c,[
      stmt(c,'INSERT INTO users(name,email,password,tipo,recovery_code_hash) VALUES(?,?,?,?,?)',name,email,password,'aluno',await recoveryHash(code)),
      stmt(c,'INSERT INTO perfis(user_id,curso_id,ra,semestre,turno,cidade) SELECT id,?,?,?,?,? FROM users WHERE email=?',course,ra,semester,shift,city,email),
      stmt(c,"INSERT INTO membros_comunidade(comunidade_id,user_id) SELECT co.id,u.id FROM comunidades co CROSS JOIN users u WHERE co.oficial=1 AND co.status='ativo' AND u.email=?",email),
    ]);
    c.user=await one(c,'SELECT id,name,email,tipo FROM users WHERE email=?',email);
    await rotate(c,c.user.id);
    return recoveryCodePage(c,code,'Conta criada');
  }
  if (path === '/login') {
    const identifier=field(c,'email').toLowerCase();
    await throttle(c,'login',5,60,identifier);
    const user=await one(c,'SELECT u.* FROM users u LEFT JOIN perfis p ON p.user_id=u.id WHERE u.email=? OR p.ra=? LIMIT 1',identifier,identifier);
    const valid=await passwordMatches(passwordField(c),user?.password);
    requireThat(user&&valid,422,'E-mail, RA ou senha incorretos.');
    await rotate(c,user.id,c.form.get('remember')==='on');
    return redirect(c,'/feed');
  }
  if (path === '/logout') {
    await rotate(c,null);
    return redirect(c,'/login','Você saiu da sua conta.');
  }
  if (path === '/reset-password' || path === '/forgot-password') {
    const identifier=field(c,'email').toLowerCase();
    await throttle(c,'recovery',5,300,identifier);
    await throttle(c,'recovery-ip',15,300,'anonymous');
    const supplied=field(c,'recovery_code',100).replace(/[-\s]/g,'').toUpperCase();
    requireThat(/^[A-F0-9]{32}$/.test(supplied),422,'Identificador ou código de recuperação inválido.');
    const user=await one(c,'SELECT u.* FROM users u LEFT JOIN perfis p ON p.user_id=u.id WHERE u.email=? OR p.ra=? LIMIT 1',identifier,identifier);
    const oldHash=await recoveryHash(supplied);
    requireThat(user?.recovery_code_hash===oldHash,422,'Identificador ou código de recuperação inválido.');
    const password=await passwordHash(newPassword(c)),code=makeRecoveryCode();
    // Consume the code atomically with the password change and session revocation.
    const result=await batch(c,[
      stmt(c,'DELETE FROM web_sessions WHERE user_id=? AND EXISTS(SELECT 1 FROM users WHERE id=? AND recovery_code_hash=?)',user.id,user.id,oldHash),
      stmt(c,'UPDATE users SET password=?,recovery_code_hash=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND recovery_code_hash=?',password,await recoveryHash(code),user.id,oldHash),
      stmt(c,'DELETE FROM account_tokens WHERE user_id=?',user.id),
    ]);
    requireThat(result[1].meta.changes===1,422,'Este código já foi utilizado. Use seu código de recuperação atual.');
    await rotate(c,null);c.user=null;
    return recoveryCodePage(c,code,'Senha atualizada');
  }
  requireThat(c.user,401,'Entre na sua conta para continuar.');
  if (path === '/password' || path === '/confirm-password' || path === '/recovery-code') {
    await throttle(c,'account-security',5,300);
    const user=await one(c,'SELECT password FROM users WHERE id=?',c.user.id);
    requireThat(await passwordMatches(passwordField(c,'current_password'),user.password),422,'A senha atual está incorreta.');
    if(path==='/confirm-password')return redirect(c,'/profile','Senha confirmada.');
    if(path==='/recovery-code'){
      const code=makeRecoveryCode();
      await run(c,'UPDATE users SET recovery_code_hash=? WHERE id=?',await recoveryHash(code),c.user.id);
      await rotate(c,c.user.id);
      return recoveryCodePage(c,code,'Novo código de recuperação');
    }
    await batch(c,[stmt(c,'UPDATE users SET password=?,updated_at=CURRENT_TIMESTAMP WHERE id=?',await passwordHash(newPassword(c)),c.user.id),
      stmt(c,'DELETE FROM web_sessions WHERE user_id=? AND id!=?',c.user.id,c.session.id)]);
    await rotate(c,c.user.id);
    return redirect(c,'/profile','Senha alterada. As outras sessões foram encerradas.');
  }
  return null;
}

export async function profileAction(c) {
  if(c.url.pathname==='/profile'&&c.method==='DELETE'){
    const user=await one(c,'SELECT password FROM users WHERE id=?',c.user.id);
    requireThat(await passwordMatches(passwordField(c),user.password),422,'A senha atual está incorreta.');
    const media=await rows(c,'SELECT imagem AS key FROM postagens WHERE user_id=? AND imagem IS NOT NULL UNION SELECT avatar FROM perfis WHERE user_id=? UNION SELECT capa FROM perfis WHERE user_id=?',c.user.id,c.user.id,c.user.id);
    await run(c,'DELETE FROM users WHERE id=?',c.user.id);
    for(const{key}of media)if(key&&c.env.BUCKET)await c.env.BUCKET.delete(key);
    await rotate(c,null);
    return redirect(c,'/login','Conta excluída.');
  }
  if(c.url.pathname==='/perfil/imagens'){
    const changes=[],newKeys=[],oldKeys=[];
    try{
      for(const name of ['avatar','capa']){
        const key=c.form.get(`remover_${name}`)==='1'?null:await upload(c,name,`perfis/${c.user.id}`,name==='avatar'?2097152:4194304);
        if(key===null&&c.form.get(`remover_${name}`)!=='1')continue;
        if(key)newKeys.push(key);if(c.user[name])oldKeys.push(c.user[name]);
        changes.push(stmt(c,`UPDATE perfis SET ${name}=? WHERE user_id=?`,key,c.user.id));
      }
      if(changes.length)await batch(c,changes);
    }catch(e){for(const key of newKeys)await c.env.BUCKET.delete(key);throw e;}
    for(const key of oldKeys)await c.env.BUCKET.delete(key);
    return redirect(c,'/perfil','Imagens atualizadas.');
  }
  const name=field(c,'name'),email=institutional(c),course=integer(c,'curso_id'),semester=integer(c,'semestre');
  requireThat(semester<=12&&await one(c,'SELECT id FROM cursos WHERE id=? AND ativo=1',course),422,'Confira o curso e o semestre.');
  requireThat(!await one(c,'SELECT id FROM users WHERE email=? AND id!=?',email,c.user.id),422,'E-mail já cadastrado.');
  const changedEmail=email!==c.user.email;
  // Changing the login address requires knowledge of the current password.
  if(changedEmail){
    const user=await one(c,'SELECT password FROM users WHERE id=?',c.user.id);
    requireThat(await passwordMatches(passwordField(c,'current_password'),user.password),422,'Confirme sua senha atual para alterar o e-mail.');
  }
  await batch(c,[
    stmt(c,'UPDATE users SET name=?,email=?,email_verified_at=NULL,updated_at=CURRENT_TIMESTAMP WHERE id=?',name,email,c.user.id),
    stmt(c,'UPDATE perfis SET curso_id=?,semestre=?,turno=?,cidade=?,biografia=?,perfil_publico=? WHERE user_id=?',course,semester,choice(c,'turno',['matutino','vespertino','noturno']),field(c,'cidade',100),field(c,'biografia',1000,false),c.form.get('perfil_publico')==='1'?1:0,c.user.id),
    ...(changedEmail?[stmt(c,'DELETE FROM account_tokens WHERE user_id=?',c.user.id),stmt(c,'DELETE FROM web_sessions WHERE user_id=? AND id!=?',c.user.id,c.session.id)]:[]),
  ]);
  if(changedEmail)await rotate(c,c.user.id);
  return redirect(c,'/profile','Perfil atualizado.');
}
