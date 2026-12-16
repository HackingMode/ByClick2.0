// Imagens usadas no painel lateral quando ha troca de tipo de cadastro.
let configuracaoVerificacao = { sms_obrigatorio: false, email_obrigatorio: true };
const cooldownsCodigo = new Map();
// Verificacoes confirmadas no servidor: chave `${tipo}:${destino}` -> instante de expiracao.
const verificacoesConfirmadas = new Map();
const CODIGO_EMAIL_IDS = ['vendEmailCodigo', 'compEmailCodigo'];
const CODIGO_SMS_IDS = ['vendSmsCodigo', 'compSmsCodigo'];
const EMAIL_IDS = ['vendEmail', 'compEmail'];
const TELEFONE_IDS = ['vendTelefone', 'compTelefone'];
const PASSOS_QUE_EXIGEM_EMAIL = ['vstep2', 'vstep3', 'vstep4', 'cstep2', 'cstep3'];

function registarVerificacaoConfirmada(tipo, destino, validadeMs = 30 * 60 * 1000) {
  const chave = `${tipo}:${String(destino || '').trim().toLowerCase()}`;
  verificacoesConfirmadas.set(chave, Date.now() + validadeMs);
}

function verificacaoConfirmada(tipo, destino) {
  const chave = `${tipo}:${String(destino || '').trim().toLowerCase()}`;
  const expira = verificacoesConfirmadas.get(chave) || 0;
  if (expira <= Date.now()) { verificacoesConfirmadas.delete(chave); return false; }
  return true;
}

function codigoEmailPreenchido() {
  const input = CODIGO_EMAIL_IDS.map(id => document.getElementById(id)).find(el => el);
  return Boolean(input && /^\d{6}$/.test(input.value.trim()));
}

function emailVerificadoNoFormulario() {
  const email = EMAIL_IDS.map(id => document.getElementById(id)).find(el => el);
  return Boolean(email && verificacaoConfirmada('email', email.value));
}

function passosExigemEmailVerificado() {
  return EMAIL_IDS.some(id => document.getElementById(id));
}

function emailVerificadoCompleto() {
  if (!emailVerificadoNoFormulario()) return false;
  if (!configuracaoVerificacao.sms_obrigatorio) return true;
  const telefone = TELEFONE_IDS.map(id => document.getElementById(id)).find(el => el);
  return Boolean(telefone && verificacaoConfirmada('sms', telefone.value));
}

function atualizarEstadoVerificacao() {
  const estado = document.querySelector('.email-code-status');
  if (estado && emailVerificadoNoFormulario()) {
    estado.textContent = 'E-mail confirmado com sucesso.';
    estado.dataset.verificado = 'true';
  }
  const botao = document.querySelector('.btn-confirmar-email-codigo');
  if (botao && emailVerificadoNoFormulario()) {
    botao.disabled = true;
    botao.textContent = 'E-mail confirmado';
  }
}

function dadosCodigosRegisto() {
  const smsCode = CODIGO_SMS_IDS.map(id => document.getElementById(id)).find(el => el);
  const phone = TELEFONE_IDS.map(id => document.getElementById(id)).find(el => el);
  const email = EMAIL_IDS.map(id => document.getElementById(id)).find(el => el);
  const emailCode = CODIGO_EMAIL_IDS.map(id => document.getElementById(id)).find(el => el);
  return {
    email: email ? email.value.trim() : '',
    codigo_email: emailCode ? emailCode.value.trim() : '',
    ...(configuracaoVerificacao.sms_obrigatorio ? { telefone: phone ? phone.value : undefined, codigo_sms: smsCode ? smsCode.value.trim() : undefined } : {})
  };
}

// Confirma o codigo junto do servidor; devolve null em caso de sucesso ou a mensagem de erro.
async function confirmarCodigosRegisto() {
  const dados = dadosCodigosRegisto();
  try {
    const response = await fetch(`${API_BASE_URL}/auth/verificar-codigo-registo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dados)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (data.campo === 'sms') {
        registarVerificacaoConfirmada('email', dados.email);
        return null;
      }
      return data.detail || 'Código inválido.';
    }
    registarVerificacaoConfirmada('email', dados.email);
    if (dados.telefone) registarVerificacaoConfirmada('sms', dados.telefone);
    const estado = document.querySelector('.email-code-status');
    if (estado) {
      estado.textContent = data.mensagem || 'E-mail confirmado com sucesso.';
      estado.dataset.verificado = 'true';
    }
    const botao = document.querySelector('.btn-confirmar-email-codigo');
    if (botao) { botao.disabled = true; botao.textContent = 'E-mail confirmado'; }
    if (typeof mostrarToast === 'function') mostrarToast(data.mensagem || 'E-mail confirmado com sucesso.', 'success');
    return null;
  } catch (_) {
    return 'Não foi possível confirmar o código. Tente novamente.';
  }
}

// Verifica automaticamente quando os 6 digitos ficam completos (digitados ou colados).
function ativarVerificacaoAutomatica() {
  const emailCode = CODIGO_EMAIL_IDS.map(id => document.getElementById(id)).find(el => el);
  if (!emailCode || emailCode.dataset.verificacaoAutomatica === 'true') return;
  emailCode.dataset.verificacaoAutomatica = 'true';
  emailCode.setAttribute('autocomplete', 'one-time-code');
  let emCurso = false;
  const tentar = async () => {
    const codigo = emailCode.value.replace(/\D/g, '');
    if (codigo !== emailCode.value) emailCode.value = codigo;
    if (codigo.length !== 6 || emCurso) return;
    if (emailVerificadoNoFormulario()) return;
    const email = EMAIL_IDS.map(id => document.getElementById(id)).find(el => el);
    if (!email || !email.value.trim()) return;
    emCurso = true;
    const estado = document.querySelector('.email-code-status');
    if (estado) estado.textContent = 'A verificar o código...';
    const erro = await confirmarCodigosRegisto();
    emCurso = false;
    if (erro) {
      if (estado) estado.textContent = erro;
      if (typeof mostrarErroInput === 'function') mostrarErroInput(emailCode, erro);
    }
  };
  emailCode.addEventListener('input', tentar);
  emailCode.addEventListener('paste', () => setTimeout(tentar, 0));
  emailCode.addEventListener('change', tentar);
  emailCode.addEventListener('blur', tentar);
  const email = EMAIL_IDS.map(id => document.getElementById(id)).find(el => el);
  if (email) email.addEventListener('input', () => {
    const botao = document.querySelector('.btn-confirmar-email-codigo');
    if (botao && !emailVerificadoNoFormulario()) { botao.disabled = false; botao.textContent = 'Confirmar e-mail'; }
    const estado = document.querySelector('.email-code-status');
    if (estado) { estado.textContent = 'Confirme o seu e-mail antes de concluir o registo.'; delete estado.dataset.verificado; }
  });
}
async function enviarCodigoCadastro(tipo, destino, button) {
  if (!destino) { mostrarToast(tipo === 'email' ? 'Introduza o seu e-mail.' : 'Introduza o seu telefone.', 'error'); return; }
  if ((cooldownsCodigo.get(`${tipo}:${destino}`) || 0) > Date.now()) return;
  try {
    const resp = await fetch(`${API_BASE_URL}/auth/enviar-codigo-registo`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ tipo, destino }) });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.detail || 'Não foi possível enviar o código.');
    mostrarToast(data.mensagem || 'Código enviado com sucesso.', 'success');
    const until = Date.now() + 60000; cooldownsCodigo.set(`${tipo}:${destino}`, until);
    if (button) { button.disabled = true; let timer = setInterval(() => { const left = Math.max(0, Math.ceil((until - Date.now()) / 1000)); button.textContent = left ? `Reenviar código (${left}s)` : 'Reenviar código'; if (!left) { button.disabled = false; clearInterval(timer); } }, 250); }
  } catch (error) { mostrarToast(error.message || 'Erro ao enviar o código.', 'error'); }
}
async function carregarConfigVerificacaoCadastro() {
  try { const response = await fetch(`${API_BASE_URL}/auth/config-verificacao`); if (response.ok) configuracaoVerificacao = await response.json(); } catch (_) {}
  const vendedor = window.location.pathname.includes('cadastro_vendedor');
  const comprador = window.location.pathname.includes('cadastro_comprador');
  if (!vendedor && !comprador) return;
  const emailId = vendedor ? 'vendEmail' : 'compEmail';
  const email = document.getElementById(emailId);
  if (!email) return;
  const box = document.createElement('div'); box.className = 'mt-3 flex flex-col gap-2';
  box.innerHTML = `<div class="flex flex-wrap gap-2"><button type="button" class="btn-enviar-email-codigo rounded border px-3 py-2 text-sm">Enviar código por e-mail</button><input id="${vendedor ? 'vendEmailCodigo' : 'compEmailCodigo'}" inputmode="numeric" maxlength="6" placeholder="Código de 6 dígitos" class="rounded border px-3 py-2"></div><p class="text-sm text-light-on-surface-variant email-code-status">Confirme o seu e-mail antes de concluir o registo.</p><button type="button" class="btn-confirmar-email-codigo rounded border px-3 py-2 text-sm">Confirmar e-mail</button>`;
  email.closest('.input-group')?.append(box);
  const codeInput = box.querySelector('input'); const send = box.querySelector('.btn-enviar-email-codigo');
  send.addEventListener('click', () => enviarCodigoCadastro('email', email.value.trim(), send));
  box.querySelector('.btn-confirmar-email-codigo').addEventListener('click', async () => {
    const erro = await confirmarCodigosRegisto();
    if (erro && typeof mostrarToast === 'function') mostrarToast(erro, 'error');
  });
  if (configuracaoVerificacao.sms_obrigatorio) {
    const tel = document.getElementById(vendedor ? 'vendTelefone' : 'compTelefone');
    const sms = document.createElement('div'); sms.className = 'mt-2 flex flex-wrap gap-2';
    sms.innerHTML = `<button type="button" class="btn-enviar-sms-codigo rounded border px-3 py-2 text-sm">Enviar código por SMS</button><input id="${vendedor ? 'vendSmsCodigo' : 'compSmsCodigo'}" inputmode="numeric" maxlength="6" placeholder="Código SMS" class="rounded border px-3 py-2">`;
    box.append(sms); sms.querySelector('button').addEventListener('click', () => enviarCodigoCadastro('sms', tel?.value.trim(), sms.querySelector('button')));
    const smsInput = sms.querySelector('input');
    const tentarSms = async () => {
      if (!/^\d{6}$/.test(smsInput.value.trim()) || verificacaoConfirmada('sms', tel?.value)) return;
      const erro = await confirmarCodigosRegisto();
      if (erro && typeof mostrarErroInput === 'function') mostrarErroInput(smsInput, erro);
    };
    smsInput.addEventListener('input', tentarSms);
    smsInput.addEventListener('paste', () => setTimeout(tentarSms, 0));
  }
  ativarVerificacaoAutomatica();
}
document.addEventListener('DOMContentLoaded', carregarConfigVerificacaoCadastro);
const images = {
  comprador:
    'https://images.unsplash.com/photo-1512436991641-6745cdb1723f?q=80&w=1200&auto=format&fit=crop',
  vendedor:
    'https://images.unsplash.com/photo-1556742049-0cfed4f6a45d?q=80&w=1200&auto=format&fit=crop',
  empresa:
    'https://images.unsplash.com/photo-1497366754035-f200968a6e72?q=80&w=1200&auto=format&fit=crop'
};

/**
 * Alterna entre formularios por tipo de usuario.
 * Usado quando a tela tem abas para comprador, vendedor ou empresa.
 */
function showForm(id, button, type) {
  const forms = document.querySelectorAll('.form-box');

  forms.forEach(form => {
    form.classList.remove('active');
  });

  const selectedForm = document.getElementById(id);

  if (selectedForm) {
    selectedForm.classList.add('active');
  }

  const buttons = document.querySelectorAll('.tab-btn');

  buttons.forEach(btn => {
    btn.classList.remove('active');
  });

  button.classList.add('active');

  const leftImage = document.getElementById('leftImage');

  if (leftImage) {
    leftImage.style.backgroundImage = `url(${images[type]})`;
  }
}

/**
 * Avanca para a proxima etapa do formulario ativo.
 * Tambem atualiza os indicadores e encerra a camera quando necessario.
 */
function atualizarResumoContatoVendedor() {
  const emailEl = document.getElementById('vendEmail');
  const telEl = document.getElementById('vendTelefone');
  const emailDisplay = document.getElementById('vendEmailDisplay');
  const telDisplay = document.getElementById('vendTelefoneDisplay');

  if (emailDisplay && emailEl && emailEl.value.trim()) {
    emailDisplay.textContent = emailEl.value.trim();
  }
  if (telDisplay && telEl && telEl.value.trim()) {
    telDisplay.textContent = telEl.value.trim();
  }
}

async function verificarCodigosPreRegistoVendedor() {
  const telefone = valorPorId('vendTelefone');
  const codigoSms = valorPorId('vendSmsCodigo');
  const email = valorPorId('vendEmail');
  const codigoEmail = valorPorId('vendEmailCodigo');

  try {
    const resp = await fetch(`${API_BASE_URL}/auth/verificar-codigo-registo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(configuracaoVerificacao.sms_obrigatorio ? { telefone, codigo_sms: codigoSms } : {}),
        email,
        codigo_email: codigoEmail
      })
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      if (data.campo === 'sms') registarVerificacaoConfirmada('email', email);
      return {
        ok: false,
        campo: data.campo || null,
        detail: data.detail || 'Os códigos informados não correspondem aos códigos enviados.'
      };
    }
    registarVerificacaoConfirmada('email', email);
    if (configuracaoVerificacao.sms_obrigatorio && telefone) registarVerificacaoConfirmada('sms', telefone);
    atualizarEstadoVerificacao();
    return { ok: true };
  } catch (error) {    return {
      ok: false,
      campo: null,
      detail: 'Erro ao validar os códigos de verificação com o servidor.'
    };
  }
}

async function nextStep(current, next) {
  if (!validarEtapa(current)) {
    return;
  }

  const temVerificacaoOtp = Boolean(
    document.getElementById('vendEmailCodigo')
  );

  if ((current === 'vstep2' || current === 'vstep3') && temVerificacaoOtp) {
    const btn = current === 'vstep3' ? document.getElementById('btnVstep3Seguinte') : null;
    const htmlOriginal = btn ? btn.innerHTML : '';
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'A verificar...';
    }

    const verificacao = await verificarCodigosPreRegistoVendedor();

    if (btn) {
      btn.disabled = false;
      btn.innerHTML = htmlOriginal;
    }

    if (!verificacao.ok) {
      if (verificacao.campo === 'sms') {
        const smsInput = document.getElementById('vendSmsCodigo');
        if (smsInput) mostrarErroInput(smsInput, verificacao.detail);
      } else {
        const emailInput = document.getElementById('vendEmailCodigo');
        if (emailInput) mostrarErroInput(emailInput, verificacao.detail);
      }
      if (typeof mostrarToast === 'function') {
        mostrarToast(verificacao.detail, 'error');
      }
      return;
    }
  }

  if (PASSOS_QUE_EXIGEM_EMAIL.includes(next) && passosExigemEmailVerificado() && !emailVerificadoCompleto()) {
    const emailInput = EMAIL_IDS.map(id => document.getElementById(id)).find(el => el);
    const mensagem = emailVerificadoNoFormulario()
      ? 'Confirme o código SMS antes de continuar.'
      : 'Confirme o seu e-mail com o código de 6 dígitos antes de continuar.';
    if (emailInput) mostrarErroInput(emailInput, mensagem);
    if (typeof mostrarToast === 'function') mostrarToast(mensagem, 'error');
    return;
  }

  const currentStep = document.getElementById(current);
  const nextStepElement = document.getElementById(next);

  if (currentStep && nextStepElement) {
    currentStep.classList.remove('active');
    nextStepElement.classList.add('active');
    updateStepDots(nextStepElement);
    stopFaceCameraWhenLeaving(current, next);
    if (next === 'vstep3') {
      atualizarResumoContatoVendedor();
    }
    if (next === 'estep3') {
      setTimeout(() => {
        if (!empresaMap) {
          const mapInstances = initLeafletMap('empresaMap', 'companyLatitude', 'companyLongitude');
          if (mapInstances) empresaMap = mapInstances;
        }
        if (empresaMap && empresaMap.map) {
          empresaMap.map.invalidateSize();
        }
      }, 80);
    }
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

function mostrarErroInput(inputElement, mensagem) {
  inputElement.classList.add('input-error');
  
  const container = inputElement.closest('.input-group') || inputElement.parentElement;
  
  // Remove erro anterior se existir
  let oldError = container.querySelector('.error-message');
  if (oldError) {
    oldError.remove();
  }
  
  const errorSpan = document.createElement('span');
  errorSpan.className = 'error-message';
  errorSpan.textContent = mensagem;
  container.appendChild(errorSpan);
}

function limparErroInput(inputElement) {
  inputElement.classList.remove('input-error');
  const container = inputElement.closest('.input-group') || inputElement.parentElement;
  let errorMsg = container.querySelector('.error-message');
  if (errorMsg) {
    errorMsg.remove();
  }
}

document.addEventListener('input', function(e) {
  if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA') {
    limparErroInput(e.target);
  }
});

function validarEtapa(stepId) {
  let valido = true;
  const step = document.getElementById(stepId);
  if (!step) return false;

  const inputs = step.querySelectorAll(
    'input:not([type="hidden"]):not([type="file"]):not([type="radio"]):not([type="checkbox"]), select, textarea'
  );
  let camposVazios = false;

  inputs.forEach(input => {
    limparErroInput(input);
    
    // Ignorar campos desativados
    if (input.disabled) return;
    
    // Validar campos obrigatórios vazios
    const isOptional =
      input.classList.contains('optional') ||
      input.id === 'vendNif' ||
      input.id === 'representativeNif' ||
      CODIGO_EMAIL_IDS.includes(input.id) ||
      CODIGO_SMS_IDS.includes(input.id) ||
      input.id.toLowerCase().includes('website');
    if (!isOptional && input.value.trim() === '') {
      mostrarErroInput(input, 'Este campo é obrigatório');
      camposVazios = true;
      valido = false;
    }
    
    // Validar números em campos de texto (Apenas nomes de pessoas)
    const camposSemNumeros = ['NomeCompleto', 'representativeName'];
    if (camposSemNumeros.some(id => input.id.includes(id))) {
      if (/\d/.test(input.value)) {
        mostrarErroInput(input, 'Não é permitido numeros aqui');
        valido = false;
      }
    }
    
    // Validar Data de Nascimento (18 anos ou 17 e 10 meses)
    if (input.type === 'date' && input.id.toLowerCase().includes('nascimento') && input.value) {
      const dataNasc = new Date(input.value);
      const hoje = new Date();
      let idade = hoje.getFullYear() - dataNasc.getFullYear();
      const m = hoje.getMonth() - dataNasc.getMonth();
      const d = hoje.getDate() - dataNasc.getDate();
      
      if (m < 0 || (m === 0 && d < 0)) {
        idade--;
      }
      
      // Checar se falta 2 meses ou menos para os 18 anos
      let faltamMenosDe2Meses = false;
      if (idade === 17) {
        // Quantos meses faltam para o mes de aniversario?
        let mesAniversario = dataNasc.getMonth();
        let mesAtual = hoje.getMonth();
        if (mesAniversario <= mesAtual) mesAniversario += 12; 
        let mesesPara18 = mesAniversario - mesAtual;
        
        // Ajuste pelos dias
        if (d > 0) {
           mesesPara18--;
        }
        
        if (mesesPara18 <= 2) {
          faltamMenosDe2Meses = true;
        }
      }
      
      if (idade < 18 && !faltamMenosDe2Meses) {
        mostrarErroInput(input, 'Só permitido a maiores de 18');
        valido = false;
      }
    }
    
    // Validacao extra para email
    if (input.type === 'email' && input.value.trim() !== '') {
      if (!validarEmail(input.value)) {
        mostrarErroInput(input, 'Email inválido');
        valido = false;
      }
    }
    
    // Validacao extra para telefone
    if (input.type === 'tel' && input.value.trim() !== '') {
      if (!validarTelefone(input.value)) {
        mostrarErroInput(input, 'Telefone inválido');
        valido = false;
      }
    }

    // Validacao extra para codigos de verificacao (6 digitos)
    if ((input.id === 'vendSmsCodigo' || input.id === 'vendEmailCodigo') && input.value.trim() !== '') {
      if (!/^\d{6}$/.test(input.value.trim())) {
        mostrarErroInput(input, 'Digite o código de 6 dígitos');
        valido = false;
      }
    }

    // Validacao extra para ano de fundacao da empresa
    if (input.id === 'companyCreationDate' && input.type === 'number' && input.value.trim() !== '') {
      const ano = Number(input.value.trim());
      const anoAtual = new Date().getFullYear();
      if (!Number.isInteger(ano) || ano < 1900 || ano > anoAtual) {
        mostrarErroInput(input, `Informe um ano válido entre 1900 e ${anoAtual}`);
        valido = false;
      }
    }
  });

  if (stepId === 'vstep2') {
    const legacyBi = document.getElementById('biInput');
    if (legacyBi && legacyBi.files.length === 0) {
      mostrarToast('Foto do BI é obrigatória', 'error');
      valido = false;
    }

    const categoriaRadios = step.querySelectorAll('input[name="vendCategoria"]');
    if (categoriaRadios.length > 0 && !step.querySelector('input[name="vendCategoria"]:checked')) {
      mostrarToast('Selecione a categoria principal em que pretende atuar', 'error');
      valido = false;
    }
  }

  if (stepId === 'vstep3') {
    const photoData = document.getElementById('facePhotoData');
    if (photoData && !photoData.value) {
      const dropzone = document.getElementById('faceVerifyDropzone');
      if (dropzone) {
        mostrarErroInput(dropzone, 'Fotografia do rosto é obrigatória');
      }
      mostrarToast('Envie a fotografia do rosto antes de continuar', 'error');
      valido = false;
    }
  }

  if (stepId === 'estep2') {
    const actividadeRadios = step.querySelectorAll('input[name="companyActivity"]');
    if (actividadeRadios.length > 0 && !step.querySelector('input[name="companyActivity"]:checked')) {
      mostrarToast('Selecione a área de actividade da empresa', 'error');
      valido = false;
    }
  }

  if (stepId === 'estep3') {
    const certidaoData = document.getElementById('companyCertidaoData');
    if (certidaoData && !certidaoData.value) {
      const dropzone = document.getElementById('certidaoDropzone');
      if (dropzone) {
        mostrarErroInput(dropzone, 'Anexe a Certidão do Registo Comercial em PDF');
      }
      mostrarToast('Anexe a Certidão do Registo Comercial (PDF) antes de continuar', 'error');
      valido = false;
    }
  }

  if (camposVazios) {
    mostrarToast('Preencha todos os campos', 'error');
  } else if (!valido) {
    mostrarToast('Corrija os erros destacados', 'error');
  }

  return valido;
}

/**
 * Volta para a etapa anterior do formulario ativo.
 * Mantem os indicadores sincronizados com a etapa exibida.
 */
function prevStep(current, prev) {
  const currentStep = document.getElementById(current);
  const prevStepElement = document.getElementById(prev);

  if (currentStep && prevStepElement) {
    currentStep.classList.remove('active');
    prevStepElement.classList.add('active');
    updateStepDots(prevStepElement);
    stopFaceCameraWhenLeaving(current, prev);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

// Marca o ponto visual correspondente a etapa atualmente aberta.
function updateStepDots(activeStep) {
  const formBox = activeStep.closest('.form-box');

  if (!formBox) {
    return;
  }

  const steps = Array.from(formBox.querySelectorAll('.step'));
  const dots = formBox.querySelectorAll('.dot');
  const activeIndex = steps.indexOf(activeStep);

  dots.forEach((dot, index) => {
    dot.classList.toggle('active', index === activeIndex);
  });
}

// Guarda o stream da camera para permitir parar a captura com seguranca.
let faceCameraStream = null;

// Inicia a camera frontal para capturar a foto do rosto do vendedor.
async function startFaceCamera() {
  const video = document.getElementById('faceCamera');
  const message = document.getElementById('cameraMessage');

  if (!video) {
    return;
  }

  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    if (message) {
      message.textContent =
        'O seu navegador nao suporta acesso direto a camera.';
    }

    return;
  }

  try {
    faceCameraStream = await navigator.mediaDevices.getUserMedia({
      video: {
        facingMode: 'user'
      },
      audio: false
    });

    video.srcObject = faceCameraStream;
    video.classList.add('active');

    if (message) {
      message.textContent =
        'Posicione o rosto no centro e clique em capturar foto.';
    }
  } catch (error) {
    if (message) {
      message.textContent =
        'Nao foi possivel acessar a camera. Verifique a permissao do navegador.';
    }
  }
}

// Captura o frame atual do video, salva em base64 e atualiza a imagem de preview.
function captureFacePhoto() {
  const video = document.getElementById('faceCamera');
  const canvas = document.getElementById('faceCanvas');
  const preview = document.getElementById('facePreview');
  const photoData = document.getElementById('facePhotoData');
  const message = document.getElementById('cameraMessage');

  if (!video || !canvas || !preview || !photoData || !faceCameraStream) {
    if (message) {
      message.textContent =
        'Inicie a camera antes de capturar a foto.';
    }

    return;
  }

  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;

  const context = canvas.getContext('2d');
  context.drawImage(video, 0, 0, canvas.width, canvas.height);

  const imageData = canvas.toDataURL('image/png');

  preview.src = imageData;
  photoData.value = imageData;

  stopFaceCamera();

  if (message) {
    message.textContent =
      'Foto capturada. Se quiser trocar, clique em refazer foto.';
  }
}

// Limpa a foto capturada e reabre a camera para uma nova tentativa.
function retakeFacePhoto() {
  const photoData = document.getElementById('facePhotoData');

  if (photoData) {
    photoData.value = '';
  }

  startFaceCamera();
}

// Encerra todas as faixas do stream para liberar a camera do dispositivo.
function stopFaceCamera() {
  const video = document.getElementById('faceCamera');

  if (faceCameraStream) {
    faceCameraStream.getTracks().forEach(track => {
      track.stop();
    });

    faceCameraStream = null;
  }

  if (video) {
    video.srcObject = null;
    video.classList.remove('active');
  }
}

// Evita que a camera continue ligada quando o usuario sai da etapa de captura.
function stopFaceCameraWhenLeaving(current, next) {
  if (current === 'vstep3' && next !== 'vstep3') {
    stopFaceCamera();
  }
}

// Previews de imagem usados nos cadastros de comprador, vendedor e empresa.
const photoPreviewRegistry = {};

loadPreview('profileInput', 'previewImage', {
  placeholderId: 'avatarPlaceholderIcon',
  previewBoxId: 'avatarPreviewBox',
  controlsId: 'buyerPhotoControls',
  emptyTriggerId: 'buyerPhotoEmptyTrigger',
  defaultMode: 'contain',
  shape: 'circle',
  maxBytes: 5 * 1024 * 1024
});
loadPreview('biInput', 'biPreview');
loadPreview('sellerProfileInput', 'sellerProfilePreview', {
  placeholderId: 'sellerAvatarIcon',
  previewBoxId: 'sellerProfilePreviewBox',
  controlsId: 'sellerProfileControls',
  emptyTriggerId: 'sellerProfileEmptyTrigger',
  defaultMode: 'contain',
  shape: 'circle',
  maxBytes: 5 * 1024 * 1024
});
loadPreview('facePhotoInput', 'facePreview', {
  placeholderId: 'facePlaceholderIcon',
  previewBoxId: 'facePreviewBox',
  controlsId: 'facePhotoControls',
  emptyTriggerId: 'facePhotoEmptyTrigger',
  hiddenInputId: 'facePhotoData',
  dropzoneId: 'faceVerifyDropzone',
  defaultMode: 'contain',
  shape: 'rounded',
  maxBytes: 5 * 1024 * 1024
});
loadPreview('companyLogoInput', 'companyLogoPreview', {
  placeholderId: 'companyLogoIcon',
  maxBytes: 5 * 1024 * 1024
});
loadPdfUpload('companyCertidaoInput', 'companyCertidaoData', 'certidao-filename', 'certidaoDropzone', 10 * 1024 * 1024);

function applyPhotoDisplayMode(imageId, mode) {
  const safeMode = mode === 'cover' ? 'cover' : 'contain';
  const img = document.getElementById(imageId);
  const cfg = photoPreviewRegistry[imageId] || {};
  const previewBox = cfg.previewBoxId ? document.getElementById(cfg.previewBoxId) : img?.parentElement;
  const shape = previewBox?.dataset?.photoShape || cfg.shape || 'rounded';

  if (img) {
    img.classList.remove('object-cover', 'object-contain');
    img.classList.add(safeMode === 'contain' ? 'object-contain' : 'object-cover');
  }

  if (previewBox) {
    previewBox.dataset.photoMode = safeMode;
    if (shape === 'circle') {
      previewBox.classList.toggle('rounded-full', safeMode === 'cover');
      previewBox.classList.toggle('rounded-md', safeMode === 'contain');
      previewBox.classList.toggle('p-1', safeMode === 'contain');
    } else {
      previewBox.classList.toggle('p-1', safeMode === 'contain');
    }
  }

  document.querySelectorAll(`[data-photo-target="${imageId}"][data-photo-mode-btn]`).forEach(btn => {
    const isActive = btn.getAttribute('data-photo-mode-btn') === safeMode;
    btn.setAttribute('aria-pressed', isActive ? 'true' : 'false');
    btn.classList.toggle('bg-light-primary', isActive);
    btn.classList.toggle('text-light-on-primary', isActive);
    btn.classList.toggle('text-light-on-surface-variant', !isActive);
    btn.classList.toggle('hover:text-light-on-surface', !isActive);
  });
}

function clearPhotoPreview(inputId) {
  const input = document.getElementById(inputId);
  if (input) {
    input.value = '';
  }

  const entry = Object.values(photoPreviewRegistry).find(item => item.inputId === inputId);
  if (!entry) return;

  const image = document.getElementById(entry.imageId);
  if (image) {
    image.src = '';
    image.classList.add('hidden');
  }

  if (entry.placeholderId) {
    const placeholder = document.getElementById(entry.placeholderId);
    if (placeholder) placeholder.classList.remove('hidden');
  }

  if (entry.hiddenInputId) {
    const hiddenInput = document.getElementById(entry.hiddenInputId);
    if (hiddenInput) hiddenInput.value = '';
  }

  if (entry.controlsId) {
    const controls = document.getElementById(entry.controlsId);
    if (controls) {
      controls.classList.add('hidden');
      controls.classList.remove('flex');
    }
  }

  if (entry.emptyTriggerId) {
    const trigger = document.getElementById(entry.emptyTriggerId);
    if (trigger) trigger.classList.remove('hidden');
  }
}

function initPhotoDisplayInteractions() {
  document.querySelectorAll('[data-photo-mode-btn][data-photo-target]').forEach(btn => {
    btn.addEventListener('click', function () {
      const targetId = this.getAttribute('data-photo-target');
      const mode = this.getAttribute('data-photo-mode-btn');
      if (targetId && mode) {
        applyPhotoDisplayMode(targetId, mode);
      }
    });
  });

  document.querySelectorAll('[data-photo-remove]').forEach(btn => {
    btn.addEventListener('click', function () {
      const inputId = this.getAttribute('data-photo-remove');
      if (inputId) {
        clearPhotoPreview(inputId);
      }
    });
  });

  const modal = document.getElementById('photoLightboxModal');
  const modalImg = document.getElementById('photoLightboxImage');
  const closeBtn = document.getElementById('closePhotoLightboxBtn');

  const closeLightbox = () => {
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    if (modalImg) modalImg.src = '';
  };

  document.querySelectorAll('[data-photo-zoom]').forEach(btn => {
    btn.addEventListener('click', function () {
      const targetId = this.getAttribute('data-photo-zoom');
      const srcImg = targetId ? document.getElementById(targetId) : null;
      if (!modal || !modalImg || !srcImg || !srcImg.src || srcImg.classList.contains('hidden')) return;
      modalImg.src = srcImg.src;
      modal.classList.remove('hidden');
      modal.classList.add('flex');
    });
  });

  closeBtn?.addEventListener('click', closeLightbox);
  modal?.addEventListener('click', e => {
    if (e.target === modal) closeLightbox();
  });
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && modal && !modal.classList.contains('hidden')) {
      closeLightbox();
    }
  });
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', initPhotoDisplayInteractions);
} else {
  initPhotoDisplayInteractions();
}

// Le o arquivo escolhido pelo usuario e mostra a imagem no elemento de preview.
function loadPreview(inputId, imageId, options = {}) {
  const input = document.getElementById(inputId);
  const image = document.getElementById(imageId);

  photoPreviewRegistry[imageId] = {
    inputId,
    imageId,
    ...options
  };

  if (input && image) {
    input.addEventListener('change', function () {
      const file = this.files && this.files[0];

      if (!file) return;

      const mime = String(file.type || '').toLowerCase();
      const name = String(file.name || '').toLowerCase();
      const isImage = mime.startsWith('image/') || /\.(png|jpe?g|webp|gif|bmp|avif|heic|heif)$/i.test(name);
      if (!isImage) {
        if (typeof mostrarToast === 'function') {
          mostrarToast('Seleccione apenas uma imagem válida (JPG, PNG ou WebP).', 'error');
        }
        this.value = '';
        return;
      }

      if (options.maxBytes && file.size > options.maxBytes) {
        if (typeof mostrarToast === 'function') {
          mostrarToast('A imagem deve ter no máximo 5 MB', 'error');
        }
        this.value = '';
        return;
      }

      const reader = new FileReader();

      reader.onload = function (e) {
        image.src = e.target.result;
        image.classList.remove('hidden');

        if (options.placeholderId) {
          const placeholder = document.getElementById(options.placeholderId);
          if (placeholder) placeholder.classList.add('hidden');
        }

        if (options.hiddenInputId) {
          const hiddenInput = document.getElementById(options.hiddenInputId);
          if (hiddenInput) hiddenInput.value = e.target.result;
        }

        if (options.controlsId) {
          const controls = document.getElementById(options.controlsId);
          if (controls) {
            controls.classList.remove('hidden');
            controls.classList.add('flex');
          }
        }

        if (options.emptyTriggerId) {
          const trigger = document.getElementById(options.emptyTriggerId);
          if (trigger) trigger.classList.add('hidden');
        }

        if (options.dropzoneId) {
          const dropzone = document.getElementById(options.dropzoneId);
          if (dropzone) limparErroInput(dropzone);
        }

        const previewBox = options.previewBoxId ? document.getElementById(options.previewBoxId) : null;
        const activeMode = previewBox?.dataset?.photoMode || options.defaultMode || 'contain';
        applyPhotoDisplayMode(imageId, activeMode);
      };

      reader.readAsDataURL(file);
    });
  }
}

function loadPdfUpload(inputId, hiddenDataId, labelId, dropzoneId, maxBytes = 10 * 1024 * 1024) {
  const input = document.getElementById(inputId);
  const hiddenInput = document.getElementById(hiddenDataId);
  const labelEl = document.getElementById(labelId);
  const dropzone = document.getElementById(dropzoneId);

  if (!input || !hiddenInput) return;

  input.addEventListener('change', function () {
    const file = this.files && this.files[0];
    if (!file) return;

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    if (!isPdf) {
      if (typeof mostrarToast === 'function') {
        mostrarToast('Selecione apenas um ficheiro em formato PDF.', 'error');
      }
      this.value = '';
      hiddenInput.value = '';
      return;
    }

    if (file.size > maxBytes) {
      if (typeof mostrarToast === 'function') {
        mostrarToast('O ficheiro PDF deve ter no máximo 10 MB.', 'error');
      }
      this.value = '';
      hiddenInput.value = '';
      return;
    }

    const reader = new FileReader();
    reader.onload = function (e) {
      hiddenInput.value = e.target.result;
      if (labelEl) {
        labelEl.textContent = file.name;
      }
      if (dropzone) {
        limparErroInput(dropzone);
      }
    };
    reader.readAsDataURL(file);
  });
}

function countWords(text) {
  return text.trim().split(/\s+/).filter(Boolean).length;
}

function validateCompanyDescription() {
  const description = document.getElementById('companyDescription');
  const error = document.getElementById('descriptionError');

  if (!description || !error) {
    return true;
  }

  const words = countWords(description.value);

  if (words < 200) {
    error.textContent = `A descricao precisa ter pelo menos 200 palavras. Atualmente: ${words}.`;
    description.focus();
    return false;
  }

  error.textContent = '';
  return true;
}

function validateCompanyPasswords() {
  const password = document.getElementById('companyPassword');
  const confirmPassword = document.getElementById('companyConfirmPassword');

  if (!password || !confirmPassword) {
    return true;
  }

  if (password.value !== confirmPassword.value) {
    confirmPassword.setCustomValidity('As senhas nao conferem.');
    confirmPassword.reportValidity();
    return false;
  }

  confirmPassword.setCustomValidity('');
  return true;
}

const companySubmitBtn = document.getElementById('companySubmitBtn');

// Define a imagem inicial do painel lateral quando a pagina possui esse elemento.
const leftImage = document.getElementById('leftImage');

if (leftImage) {
  leftImage.style.backgroundImage = `url(${images.comprador})`;
}

// Funções de validação para cadastros

// Helper para validar se um valor está vazio (inclui espaços em branco)
function estaVazio(valor) {
  return !valor || typeof valor !== 'string' || valor.trim() === '';
}

// Helper para validar comprimento mínimo
function temComprimentoMinimo(valor, minimo) {
  return typeof valor === 'string' && valor.trim().length >= minimo;
}

// Helper para trim e validar
function trimAndValidate(valor, minLength = 1) {
  const trimmed = typeof valor === 'string' ? valor.trim() : '';
  return trimmed.length >= minLength ? trimmed : '';
}

function textoInputPorTipo(tipo, indice = 0) {
  return trimAndValidate(document.querySelectorAll(`input[type="${tipo}"]`)[indice]?.value);
}

function valorSelect(indice = 0) {
  return document.querySelectorAll('select')[indice]?.value?.trim() || '';
}

function normalizarGenero(valor) {
  const genero = valor?.toLowerCase();

  if (genero === 'masculino' || genero === 'feminino' || genero === 'outro') {
    return genero;
  }

  return null;
}

function tipoLojaPorCategoria(categoria) {
  const valor = categoria?.toLowerCase() || '';

  if (valor.includes('serv')) {
    return 'servicos';
  }

  if (valor.includes('imov') || valor.includes('imóv')) {
    return 'imobiliaria';
  }

  if (valor.includes('outros')) {
    return 'ambos';
  }

  return 'produtos';
}

function mostrarErrosCadastro(erros) {
  erros.forEach(erro => mostrarToast(erro, 'error'));
}

function validarSenhasBasicas(senha, confirmarSenha, erros) {
  if (!senha) {
    erros.push('Senha e obrigatoria');
  } else if (senha.length < 8) {
    erros.push('Senha deve ter pelo menos 8 caracteres');
  }

  if (!confirmarSenha) {
    erros.push('Confirmacao de senha e obrigatoria');
  } else if (senha !== confirmarSenha) {
    erros.push('As senhas nao coincidem');
  }
}

function getBase64FromImage(imageId) {
  const img = document.getElementById(imageId);
  if (img && img.src && img.src.startsWith('data:image/')) {
    return img.src;
  }
  return null;
}

function coletarDadosComprador() {
  const dados = {
    nome_completo: valorPorId('compNomeCompleto'),
    nome_utilizador: valorPorId('compNomeUtilizador'),
    email: valorPorId('compEmail'),
    numero_telefone: valorPorId('compTelefone'),
    genero: normalizarGenero(valorPorId('compGenero')),
    data_nascimento: valorPorId('compDataNascimento') || null,
    provincia: valorPorId('compProvincia') || null,
    municipio: valorPorId('compMunicipio') || null,
    bairro: valorPorId('compBairro') || null,
    endereco_completo: valorPorId('compRua') || null,
    senha: valorPorId('compSenha'),
    confirmar_senha: valorPorId('compConfirmarSenha'),
    codigo_email: valorPorId('compEmailCodigo') || null,
    foto_perfil: getBase64FromImage('previewImage')
  };
  if (document.getElementById('compSmsCodigo')) dados.codigo_sms = valorPorId('compSmsCodigo') || null;
  return dados;
}

function coletarDadosVendedor() {
  const categoriaEl = document.querySelector('input[name="vendCategoria"]:checked');
  const tipoLoja = categoriaEl ? tipoLojaPorCategoria(categoriaEl.value) : 'ambos';
  const termosEl = document.getElementById('vendTermosPlataforma');
  const privacidadeEl = document.getElementById('vendPoliticaPrivacidade');

  const dados = {
    nome_completo: valorPorId('vendNomeCompleto'),
    nome_utilizador: valorPorId('vendNomeUtilizador'),
    email: valorPorId('vendEmail'),
    numero_telefone: valorPorId('vendTelefone'),
    whatsapp: valorPorId('vendWhatsapp') || null,
    genero: normalizarGenero(valorPorId('vendGenero')),
    data_nascimento: valorPorId('vendDataNascimento') || null,
    provincia: valorPorId('vendProvincia') || null,
    municipio: valorPorId('vendMunicipio') || null,
    bairro: valorPorId('vendBairro') || null,
    endereco_completo: valorPorId('vendRua') || null,
    numero_bi: valorPorId('vendBi'),
    nome_loja: valorPorId('vendNomeUtilizador'),
    descricao_loja: valorPorId('vendDescricao') || null,
    tipo_loja: tipoLoja,
    foto_perfil: getBase64FromImage('sellerProfilePreview'),
    foto_rosto: valorPorId('facePhotoData') || getBase64FromImage('facePreview'),
    aceitou_termos: termosEl && privacidadeEl ? (termosEl.checked && privacidadeEl.checked) : true,
    senha: valorPorId('vendSenha'),
    confirmar_senha: valorPorId('vendConfirmarSenha')
  };
  dados.codigo_email = valorPorId('vendEmailCodigo') || null;

  if (document.getElementById('vendSmsCodigo')) {
    dados.codigo_sms = valorPorId('vendSmsCodigo') || null;
  }
  if (document.getElementById('vendEmailCodigo')) {
    dados.codigo_email = valorPorId('vendEmailCodigo') || null;
  }

  if (document.getElementById('vendLatitude')) {
    dados.latitude = parseFloat(valorPorId('vendLatitude')) || null;
  }
  if (document.getElementById('vendLongitude')) {
    dados.longitude = parseFloat(valorPorId('vendLongitude')) || null;
  }
  if (document.getElementById('vendNif')) {
    dados.nif = valorPorId('vendNif') || null;
  }
  if (document.getElementById('vendDataEmissao')) {
    dados.data_emissao = valorPorId('vendDataEmissao') || null;
  }
  if (document.getElementById('vendDataValidade')) {
    dados.data_validade = valorPorId('vendDataValidade') || null;
  }

  return dados;
}

function valorPorId(id) {
  return trimAndValidate(document.getElementById(id)?.value);
}

function coletarDadosEmpresa() {
  const activityEl = document.querySelector('input[name="companyActivity"]:checked');
  const activity = activityEl ? activityEl.value : '';
  const legacyCategory = valorPorId('companyCategory');
  const legacyType = valorPorId('companyType');

  let tipoLoja = 'produtos';
  let tipoEmpresa = legacyType || null;
  let categoriaPrincipal = legacyCategory || null;

  if (activity === 'comercio') {
    tipoLoja = 'produtos';
    tipoEmpresa = 'Comércio';
    categoriaPrincipal = 'Comércio';
  } else if (activity === 'servicos') {
    tipoLoja = 'servicos';
    tipoEmpresa = 'Prestadora de serviços';
    categoriaPrincipal = 'Serviços';
  } else if (activity === 'imobiliaria') {
    tipoLoja = 'imobiliaria';
    tipoEmpresa = 'Imobiliária';
    categoriaPrincipal = 'Imobiliária';
  } else if (legacyCategory) {
    tipoLoja = tipoLojaPorCategoria(legacyCategory);
  }

  const criacaoBruta = valorPorId('companyCreationDate');
  const dataCriacaoNorm = /^\d{4}$/.test(criacaoBruta) ? `${criacaoBruta}-01-01` : (criacaoBruta || null);
  const rua = valorPorId('companyStreet');
  const numeroEdificio = valorPorId('companyBuildingNumber');
  const enderecoCompleto = [rua, numeroEdificio ? `nº ${numeroEdificio}` : ''].filter(Boolean).join(', ') || null;
  const termosEl = document.getElementById('companyTermosPlataforma');
  const privacidadeEl = document.getElementById('companyPoliticaPrivacidade');

  const dados = {
    nome_empresa: valorPorId('companyName'),
    nif: valorPorId('companyNif'),
    tipo_empresa: tipoEmpresa,
    categoria_principal: categoriaPrincipal,
    data_criacao: dataCriacaoNorm,
    provincia: valorPorId('companyProvince'),
    municipio: valorPorId('companyMunicipality'),
    latitude: parseFloat(valorPorId('companyLatitude')) || null,
    longitude: parseFloat(valorPorId('companyLongitude')) || null,
    telefone: valorPorId('companyPhone'),
    email: valorPorId('companyEmail'),
    whatsapp: valorPorId('companyWhatsapp') || null,
    descricao: valorPorId('companyDescription') || null,
    aceitou_termos: termosEl && privacidadeEl ? (termosEl.checked && privacidadeEl.checked) : true,
    senha: valorPorId('companyPassword'),
    confirmar_senha: valorPorId('companyConfirmPassword'),
    tipo_loja: tipoLoja,
    foto_perfil: getBase64FromImage('companyLogoPreview')
  };

  if (/^\d{4}$/.test(criacaoBruta)) {
    dados.ano_fundacao = Number(criacaoBruta);
  }
  if (document.getElementById('companyAltPhone')) {
    dados.telefone_alternativo = valorPorId('companyAltPhone') || null;
  }
  if (document.getElementById('companyDistrict')) {
    dados.bairro = valorPorId('companyDistrict') || null;
  }
  if (enderecoCompleto) {
    dados.endereco_completo = enderecoCompleto;
  }
  if (numeroEdificio) {
    dados.numero_edificio = numeroEdificio;
  }
  if (document.getElementById('companyCertidaoData')) {
    dados.certidao_comercial = valorPorId('companyCertidaoData') || null;
  }
  if (document.getElementById('companyWebsite')) {
    dados.website = valorPorId('companyWebsite') || null;
  }
  if (document.getElementById('representativeName')) {
    dados.representante_nome = valorPorId('representativeName') || null;
    dados.representante_cargo = valorPorId('representativeRole') || null;
    dados.representante_bi = valorPorId('representativeBi') || null;
    dados.representante_nif = valorPorId('representativeNif') || null;
    dados.representante_telefone = valorPorId('representativePhone') || null;
    dados.representante_email = valorPorId('representativeEmail') || null;
  }
  if (document.getElementById('iban')) {
    dados.iban = valorPorId('iban') || null;
    dados.titular_conta = valorPorId('accountHolder') || null;
    dados.numero_express = valorPorId('expressNumber') || null;
    dados.paypay_entidade = valorPorId('paypalEntity') || null;
    dados.paypay_referencia = valorPorId('paypalReference') || null;
  }

  return dados;
}

function validarFormularioCadastro(dados) {
  const erros = [];

  const nomCompleto = dados.nome_completo;
  const nomeUtilizador = dados.nome_utilizador;
  const email = dados.email;
  const numeroTelefone = dados.numero_telefone;

  if (estaVazio(nomCompleto)) {
    erros.push('Nome completo é obrigatório');
  }

  if (estaVazio(nomeUtilizador)) {
    erros.push('Nome de utilizador é obrigatório');
  } else if (!temComprimentoMinimo(nomeUtilizador, 3)) {
    erros.push('Nome de utilizador deve ter pelo menos 3 caracteres');
  }

  if (estaVazio(email)) {
    erros.push('Email é obrigatório');
  } else if (!validarEmail(email)) {
    erros.push('Email inválido');
  }

  if (estaVazio(numeroTelefone)) {
    erros.push('Número de telefone é obrigatório');
  } else if (!validarTelefone(numeroTelefone)) {
    erros.push('Número de telefone inválido (deve ter 9 ou 12 dígitos)');
  }

  const senha = dados.senha;
  const confirmarSenha = dados.confirmar_senha;

  if (estaVazio(senha)) {
    erros.push('Senha é obrigatória');
  } else if (!temComprimentoMinimo(senha, 8)) {
    erros.push('Senha deve ter pelo menos 8 caracteres');
  }

  if (estaVazio(confirmarSenha)) {
    erros.push('Confirmação de senha é obrigatória');
  } else if (senha !== confirmarSenha) {
    erros.push('As senhas não coincidem');
  }

  return erros;
}

function validarFormularioVendedor() {
  const dados = coletarDadosVendedor();
  const erros = validarFormularioCadastro(dados);

  const whatsappEl = document.getElementById('vendWhatsapp');
  if (whatsappEl) {
    if (estaVazio(dados.whatsapp)) {
      erros.push('Número do WhatsApp é obrigatório');
    } else if (!validarTelefone(dados.whatsapp)) {
      erros.push('Número do WhatsApp inválido');
    }
  }

  if (estaVazio(dados.numero_bi)) {
    erros.push('Número do BI é obrigatório');
  }

  const descricaoEl = document.getElementById('vendDescricao');
  if (descricaoEl && estaVazio(dados.descricao_loja)) {
    erros.push('Descrição do perfil é obrigatória');
  }

  if (document.getElementById('vendDataEmissao') && !dados.data_emissao) {
    erros.push('Data de emissão do BI é obrigatória');
  }

  if (document.getElementById('vendDataValidade') && !dados.data_validade) {
    erros.push('Data de validade do BI é obrigatória');
  }

  const termosEl = document.getElementById('vendTermosPlataforma');
  const privacidadeEl = document.getElementById('vendPoliticaPrivacidade');
  if (termosEl) {
    limparErroInput(termosEl);
    if (!termosEl.checked) {
      mostrarErroInput(termosEl, 'Aceite os Termos da plataforma');
      erros.push('Aceite os Termos da plataforma para continuar');
    }
  }
  if (privacidadeEl) {
    limparErroInput(privacidadeEl);
    if (!privacidadeEl.checked) {
      mostrarErroInput(privacidadeEl, 'Aceite a Política de Privacidade');
      erros.push('Aceite a Política de Privacidade para continuar');
    }
  }

  return erros;
}

function validarFormularioEmpresa() {
  const erros = [];
  const dados = coletarDadosEmpresa();

  if (!validateCompanyDescription() || !validateCompanyPasswords()) {
    erros.push('Corrija os dados da empresa antes de enviar');
  }

  const obrigatorios = [
    ['Nome da empresa', dados.nome_empresa],
    ['NIF empresarial', dados.nif],
    ['Provincia', dados.provincia],
    ['Municipio', dados.municipio],
    ['Telefone empresarial', dados.telefone],
    ['Email empresarial', dados.email],
    ['WhatsApp empresarial', dados.whatsapp],
  ];

  if (document.getElementById('companyType')) {
    obrigatorios.push(['Tipo de empresa', dados.tipo_empresa]);
  }
  if (document.getElementById('companyCategory')) {
    obrigatorios.push(['Categoria principal', dados.categoria_principal]);
  }
  if (document.getElementById('companyCreationDate')) {
    obrigatorios.push(['Ano / Data de criacao da empresa', valorPorId('companyCreationDate')]);
  }
  if (document.getElementById('companyDescription')) {
    obrigatorios.push(['Descricao da empresa', dados.descricao]);
  }
  if (document.getElementById('companyDistrict')) {
    obrigatorios.push(['Distrito / Bairro', dados.bairro]);
  }
  if (document.getElementById('companyStreet')) {
    obrigatorios.push(['Rua / Avenida', valorPorId('companyStreet')]);
  }
  if (document.getElementById('companyBuildingNumber')) {
    obrigatorios.push(['Numero do edificio', valorPorId('companyBuildingNumber')]);
  }
  if (document.getElementById('companyCertidaoData')) {
    obrigatorios.push(['Certidao do Registo Comercial (PDF)', dados.certidao_comercial]);
  }
  if (document.getElementById('representativeName')) {
    obrigatorios.push(
      ['Nome do representante', dados.representante_nome],
      ['Cargo do representante', dados.representante_cargo],
      ['BI do representante', dados.representante_bi],
      ['Telefone do representante', dados.representante_telefone],
      ['Email do representante', dados.representante_email]
    );
  }

  obrigatorios.forEach(([campo, valor]) => {
    if (estaVazio(valor)) {
      erros.push(`${campo} e obrigatorio`);
    }
  });

  if (!estaVazio(dados.email) && !validarEmail(dados.email)) {
    erros.push('Email empresarial invalido');
  }

  if (!estaVazio(dados.representante_email) && !validarEmail(dados.representante_email)) {
    erros.push('Email do representante invalido');
  }

  if (!estaVazio(dados.telefone) && !validarTelefone(dados.telefone)) {
    erros.push('Telefone empresarial invalido');
  }

  if (!estaVazio(dados.telefone_alternativo) && !validarTelefone(dados.telefone_alternativo)) {
    erros.push('Telefone alternativo invalido');
  }

  if (!estaVazio(dados.whatsapp) && !validarTelefone(dados.whatsapp)) {
    erros.push('WhatsApp empresarial invalido');
  }

  if (!estaVazio(dados.representante_telefone) && !validarTelefone(dados.representante_telefone)) {
    erros.push('Telefone do representante invalido');
  }

  const termosEl = document.getElementById('companyTermosPlataforma');
  const privacidadeEl = document.getElementById('companyPoliticaPrivacidade');
  if (termosEl) {
    limparErroInput(termosEl);
    if (!termosEl.checked) {
      mostrarErroInput(termosEl, 'Aceite os termos e condições');
      erros.push('Aceite os termos e condições para continuar');
    }
  }
  if (privacidadeEl) {
    limparErroInput(privacidadeEl);
    if (!privacidadeEl.checked) {
      mostrarErroInput(privacidadeEl, 'Aceite a política de privacidade');
      erros.push('Aceite a política de privacidade para continuar');
    }
  }

  if (estaVazio(dados.senha)) {
    erros.push('Senha é obrigatória');
  } else if (!temComprimentoMinimo(dados.senha, 8)) {
    erros.push('Senha deve ter pelo menos 8 caracteres');
  }

  if (estaVazio(dados.confirmar_senha)) {
    erros.push('Confirmação de senha é obrigatória');
  } else if (dados.senha !== dados.confirmar_senha) {
    erros.push('As senhas não coincidem');
  }

  return erros;
}

async function finalizarCadastro(resultado, dados = null, ehVendedor = false) {
  const data = resultado.data || {};
  const enviado = data.email_enviado;

  if (ehVendedor && !enviado) {
    if (data.access_token) {
      localStorage.setItem('access_token', data.access_token);
      if (data.refresh_token) localStorage.setItem('refresh_token', data.refresh_token);
      localStorage.setItem('token_type', data.token_type || 'bearer');
      localStorage.setItem('login_timestamp', String(Date.now()));
    } else if (dados?.email && dados?.senha && typeof login === 'function') {
      await login(dados.email, dados.senha);
    }

    if (estaAutenticado() && typeof obterMeuPerfil === 'function') {
      const perfil = await obterMeuPerfil();
      if (perfil.success && perfil.data) {
        localStorage.setItem('usuario', JSON.stringify(perfil.data));
      }
      mostrarToast(resultado.mensagem || 'Conta de anunciante criada com sucesso!', 'success', 3000);
      setTimeout(() => {
        window.location.href = '../../paineis/painel_vendedor/painel_vendedor.html';
      }, 900);
      return;
    }
  }

  mostrarToast(resultado.mensagem || 'Registo efectuado.', enviado ? 'success' : 'warning', 4000);
  setTimeout(() => {
    window.location.href = enviado ? `/verificar-email/?id=${encodeURIComponent(resultado.utilizador_id)}` : '../../login/';
  }, enviado ? 1200 : 3500);
}

async function submeterCadastro(event, botao, config) {
  event.preventDefault();

  const erros = config.validar();
  if (erros.length > 0) {
    mostrarErrosCadastro(erros);
    return;
  }

  const htmlOriginal = botao.innerHTML;
  botao.disabled = true;
  botao.textContent = 'Registando...';
  mostrarLoading(true);

  try {
    const dados = config.coletar();
    const resultado = await config.registar(dados);

    if (resultado.success) {
      const ehVendedor = window.location.pathname.includes('cadastro_vendedor');
      await finalizarCadastro(resultado, dados, ehVendedor);
      return;
    }

    mostrarToast(resultado.error || 'Erro ao registar', 'error');
  } catch (erro) {
    mostrarToast('Erro ao conectar com o servidor', 'error');
    console.error('Erro:', erro);
  } finally {
    mostrarLoading(false);
    botao.disabled = false;
    botao.innerHTML = htmlOriginal;
  }
}

document.addEventListener('DOMContentLoaded', function() {
  const pathname = window.location.pathname;

  if (pathname.includes('cadastro_vendedor')) {
    const submitBtn = document.querySelector('.submit-btn');
    submitBtn?.addEventListener('click', event => submeterCadastro(event, submitBtn, {
      validar: validarFormularioVendedor,
      coletar: coletarDadosVendedor,
      registar: typeof registarAnunciante === 'function' ? registarAnunciante : registarVendedor,
      sucesso: 'Cadastro de anunciante realizado com sucesso!'
    }));
  }

  if (pathname.includes('cadastro_empresa')) {
    const companySubmitBtn = document.getElementById('companySubmitBtn');
    companySubmitBtn?.addEventListener('click', event => submeterCadastro(event, companySubmitBtn, {
      validar: validarFormularioEmpresa,
      coletar: coletarDadosEmpresa,
      registar: registarEmpresa,
      sucesso: 'Cadastro de empresa realizado com sucesso!'
    }));
  }
});

// Conectar formulário de cadastro cliente com a API
document.addEventListener('DOMContentLoaded', function() {
  const submitBtn = document.querySelector('.submit-btn');

  if (submitBtn && window.location.pathname.includes('cadastro_comprador')) {
    submitBtn.addEventListener('click', async function(e) {
      e.preventDefault();

      // Coletar dados do formulário
      const dados = coletarDadosComprador();
      
      // Validar formulário
      const erros = validarFormularioCadastro(dados);
      if (erros.length > 0) {
        erros.forEach(erro => mostrarToast(erro, 'error'));
        return;
      }

      submitBtn.disabled = true;
      const textoOriginal = submitBtn.textContent;
      submitBtn.textContent = 'Registando...';
      mostrarLoading(true);

      try {
        const registarFn = typeof registarCliente === 'function' ? registarCliente : registarComprador;
        const resultado = await registarFn(dados);

        if (resultado.success) {
          mostrarLoading(false);
          finalizarCadastro(resultado);
        } else {
          mostrarLoading(false);
          const mensagem = resultado.error || 'Erro ao registar';
          mostrarToast(mensagem, 'error');

          // Tratar erros específicos da API
          if (resultado.status === 400) {
            if (mensagem.includes('email')) {
              mostrarToast('Este email já está registado', 'error');
            } else if (mensagem.includes('utilizador') || mensagem.includes('username')) {
              mostrarToast('Este nome de utilizador já existe', 'error');
            } else if (mensagem.includes('telefone')) {
              mostrarToast('Este número de telefone já está registado', 'error');
            }
          }
        }
      } catch (erro) {
        mostrarLoading(false);
        mostrarToast('Erro ao conectar com o servidor', 'error');
        console.error('Erro:', erro);
      } finally {
        submitBtn.disabled = false;
        submitBtn.textContent = textoOriginal;
      }
    });
  }
});

// =========================================================
// CARREGAMENTO DINÂMICO DE PROVÍNCIAS E MUNICÍPIOS
// =========================================================

async function carregarProvincias() {
  try {
    const response = await fetch(`${API_BASE_URL}/localidades/provincias`);
    const provincias = await response.json();
    return provincias;
  } catch (error) {
    console.error('Erro ao carregar províncias:', error);
    return [];
  }
}

async function carregarMunicipios(provinciaId) {
  try {
    const response = await fetch(`${API_BASE_URL}/localidades/provincias/${provinciaId}/municipios`);
    const municipios = await response.json();
    return municipios;
  } catch (error) {
    console.error('Erro ao carregar municípios:', error);
    return [];
  }
}

let municipiosSelectSeq = 0;
let empresaReverseSeq = 0;
const provinciasSelectPromises = {};

function normalizarTextoGeo(valor) {
  return String(valor || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[-_]+/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase()
    .trim();
}

function encontrarMelhorOption(selectEl, alvoTexto) {
  if (!selectEl || !alvoTexto) return null;
  const normAlvo = normalizarTextoGeo(alvoTexto);
  const options = Array.from(selectEl.options).filter((o) => o.value);
  let match = options.find((o) => normalizarTextoGeo(o.value) === normAlvo);
  if (match) return match;
  match = options.find((o) => {
    const normOpt = normalizarTextoGeo(o.value);
    return normAlvo.includes(normOpt) || normOpt.includes(normAlvo);
  });
  return match || null;
}

async function carregarEPopularMunicipios(provinciaId, municipioSelect, municipioParaSelecionar = '') {
  if (!municipioSelect) return;
  const seq = ++municipiosSelectSeq;
  municipioSelect.innerHTML = '<option value="">A carregar...</option>';
  municipioSelect.disabled = true;

  if (!provinciaId) {
    municipioSelect.innerHTML = '<option value="">Selecione uma província primeiro</option>';
    return;
  }

  const municipios = await carregarMunicipios(provinciaId);
  if (seq !== municipiosSelectSeq) return;

  municipioSelect.innerHTML = '<option value="">Selecione um município</option>';
  municipioSelect.disabled = false;
  municipios.forEach(m => {
    const option = document.createElement('option');
    option.value = m.nome;
    option.textContent = m.nome;
    municipioSelect.appendChild(option);
  });

  if (municipioParaSelecionar) {
    const matchMun = encontrarMelhorOption(municipioSelect, municipioParaSelecionar);
    if (matchMun) {
      municipioSelect.value = matchMun.value;
      limparErroInput(municipioSelect);
    }
  }
}

function popularSelectProvincias(selectId, municipioSelectId) {
  const select = document.getElementById(selectId);
  const municipioSelect = document.getElementById(municipioSelectId);
  if (!select) return;

  provinciasSelectPromises[selectId] = carregarProvincias().then(provincias => {
    select.innerHTML = '<option value="">Selecione uma província</option>';
    provincias.forEach(p => {
      const option = document.createElement('option');
      option.value = p.nome; // Mantemos como string pois a BD espera o nome da província
      option.dataset.id = p.id;
      option.textContent = p.nome;
      select.appendChild(option);
    });
    return provincias;
  });

  if (municipioSelect) {
    select.addEventListener('change', function() {
      const selectedOption = this.options[this.selectedIndex];
      const provinciaId = selectedOption?.dataset?.id;
      carregarEPopularMunicipios(provinciaId, municipioSelect);
    });
  }
}

async function selecionarProvinciaEMunicipioEmpresa(provinciaNome, municipioNome) {
  const provSelect = document.getElementById('companyProvince');
  const munSelect = document.getElementById('companyMunicipality');
  if (!provSelect) return;

  if (provinciasSelectPromises.companyProvince) {
    await provinciasSelectPromises.companyProvince;
  } else if (provSelect.options.length <= 1) {
    const provincias = await carregarProvincias();
    provSelect.innerHTML = '<option value="">Selecione uma província</option>';
    provincias.forEach(p => {
      const option = document.createElement('option');
      option.value = p.nome;
      option.dataset.id = p.id;
      option.textContent = p.nome;
      provSelect.appendChild(option);
    });
  }

  const matchProv = encontrarMelhorOption(provSelect, provinciaNome);
  if (!matchProv) return;

  provSelect.value = matchProv.value;
  limparErroInput(provSelect);

  if (munSelect) {
    await carregarEPopularMunicipios(matchProv.dataset.id, munSelect, municipioNome);
  }
}

async function preencherEnderecoEmpresaPorCoordenadas(lat, lng) {
  const provEl = document.getElementById('companyProvince');
  const districtEl = document.getElementById('companyDistrict');
  const streetEl = document.getElementById('companyStreet');
  const statusEl = document.getElementById('empresaMapStatus');
  if (!provEl && !districtEl && !streetEl) return;

  if (statusEl) {
    statusEl.textContent = `A identificar província, município, distrito/bairro e rua (${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)})...`;
    statusEl.classList.remove('text-success');
    statusEl.classList.add('text-light-on-surface-variant');
  }

  const seq = ++empresaReverseSeq;
  try {
    const resp = await fetch(
      `${API_BASE_URL}/localidades/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}`
    );
    if (!resp.ok) throw new Error('Falha na geocodificação reversa');
    const geo = await resp.json();
    if (seq !== empresaReverseSeq) return;

    if (districtEl && geo.bairro) {
      districtEl.value = geo.bairro;
      limparErroInput(districtEl);
    }
    if (streetEl && geo.endereco_completo) {
      streetEl.value = geo.endereco_completo;
      limparErroInput(streetEl);
    }
    if (geo.provincia) {
      await selecionarProvinciaEMunicipioEmpresa(geo.provincia, geo.municipio || '');
    }

    if (seq === empresaReverseSeq && statusEl) {
      const resumo = [geo.endereco_completo, geo.bairro, geo.municipio, geo.provincia]
        .filter(Boolean)
        .join(' • ');
      statusEl.textContent = resumo
        ? `Endereço preenchido automaticamente: ${resumo}`
        : `Coordenadas selecionadas: ${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}`;
      statusEl.classList.remove('text-light-on-surface-variant');
      statusEl.classList.add('text-success');
    }
  } catch {
    if (seq === empresaReverseSeq && statusEl) {
      statusEl.textContent = `Coordenadas selecionadas: ${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}. Complete ou ajuste os campos de endereço abaixo.`;
      statusEl.classList.remove('text-success');
      statusEl.classList.add('text-light-on-surface-variant');
    }
  }
}

document.addEventListener('DOMContentLoaded', function() {
  const pathname = window.location.pathname;
  if (pathname.includes('cadastro_vendedor')) {
    popularSelectProvincias('vendProvincia', 'vendMunicipio');
  } else if (pathname.includes('cadastro_comprador')) {
    popularSelectProvincias('compProvincia', 'compMunicipio');
  } else if (pathname.includes('cadastro_empresa')) {
    popularSelectProvincias('companyProvince', 'companyMunicipality');
  }
});

// Map Initialization variables
let vendedorMap, empresaMap;

function atualizarCoordsTexto(lat, lng) {
  const coordsEl = document.getElementById('map-coords');
  if (coordsEl) {
    coordsEl.textContent = `${Number(lat).toFixed(4)}, ${Number(lng).toFixed(4)}`;
  }
}

function initLeafletMap(mapId, latId, lngId, defaultLat = -8.839988, defaultLng = 13.289437) {
  const mapElement = document.getElementById(mapId);
  if (!mapElement || typeof L === 'undefined') return null;

  const map = L.map(mapId).setView([defaultLat, defaultLng], 12);
  L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxZoom: 19,
    attribution: '© OpenStreetMap'
  }).addTo(map);

  const marker = L.marker([defaultLat, defaultLng], { draggable: true }).addTo(map);

  const syncPosition = (lat, lng, shouldReverse = false) => {
    const latInput = document.getElementById(latId);
    const lngInput = document.getElementById(lngId);
    if (latInput) latInput.value = lat;
    if (lngInput) lngInput.value = lng;
    atualizarCoordsTexto(lat, lng);
    if (shouldReverse && mapId === 'empresaMap') {
      preencherEnderecoEmpresaPorCoordenadas(lat, lng);
    }
  };

  marker.on('dragend', function () {
    const position = marker.getLatLng();
    syncPosition(position.lat, position.lng, true);
  });

  map.on('click', function (e) {
    marker.setLatLng(e.latlng);
    syncPosition(e.latlng.lat, e.latlng.lng, true);
  });

  return { map, marker };
}

function obterMinhaLocalizacao(mapObj, latId, lngId) {
  if (navigator.geolocation) {
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const lat = position.coords.latitude;
        const lng = position.coords.longitude;
        mapObj.map.setView([lat, lng], 15);
        mapObj.marker.setLatLng([lat, lng]);
        const latInput = document.getElementById(latId);
        const lngInput = document.getElementById(lngId);
        if (latInput) latInput.value = lat;
        if (lngInput) lngInput.value = lng;
        atualizarCoordsTexto(lat, lng);
        if (latId === 'companyLatitude') {
          preencherEnderecoEmpresaPorCoordenadas(lat, lng);
        }
        mostrarToast('Localização obtida com sucesso!', 'success');
      },
      () => {
        mostrarToast('Não foi possível obter a sua localização. Por favor, arraste o marcador.', 'error');
      }
    );
  } else {
    mostrarToast('Geolocalização não suportada. Por favor, arraste o marcador.', 'error');
  }
}

function obterMinhaLocalizacaoVendedor() {
  if (!vendedorMap) {
    const mapInstances = initLeafletMap('vendedorMap', 'vendLatitude', 'vendLongitude');
    if (mapInstances) vendedorMap = mapInstances;
  }
  if (vendedorMap) obterMinhaLocalizacao(vendedorMap, 'vendLatitude', 'vendLongitude');
}

function obterMinhaLocalizacaoEmpresa() {
  if (!empresaMap) {
    const mapInstances = initLeafletMap('empresaMap', 'companyLatitude', 'companyLongitude');
    if (mapInstances) empresaMap = mapInstances;
  }
  if (empresaMap) obterMinhaLocalizacao(empresaMap, 'companyLatitude', 'companyLongitude');
}

document.addEventListener('DOMContentLoaded', function() {
  const pathname = window.location.pathname;
  if (pathname.includes('cadastro_vendedor')) {
    setTimeout(() => {
      const mapInstances = initLeafletMap('vendedorMap', 'vendLatitude', 'vendLongitude');
      if (mapInstances) vendedorMap = mapInstances;
    }, 500);
  }
  if (pathname.includes('cadastro_empresa')) {
    setTimeout(() => {
      const mapInstances = initLeafletMap('empresaMap', 'companyLatitude', 'companyLongitude');
      if (mapInstances) empresaMap = mapInstances;
    }, 500);
  }
});
