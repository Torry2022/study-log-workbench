export function diagnosticEventLabel(value: string): string {
  switch (value) {
    case 'app.start': return '启动应用';
    case 'app.background': return '进入后台';
    case 'app.foreground': return '返回应用';
    case 'app.stop': return '关闭应用';
    case 'request.start': return '发起请求';
    case 'request.end': return '请求完成';
    case 'request.error': return '请求中断';
    case 'auth.restore': return '恢复登录状态';
    case 'auth.accepted': return '登录验证通过';
    case 'auth.rejected': return '登录验证失效';
    case 'auth.logout': return '退出登录';
    case 'credential.found': return '读取登录凭据';
    case 'credential.missing': return '等待登录';
    case 'credential.error': return '凭据读取失败';
    case 'search.start': return '开始搜索';
    case 'search.results': return '搜索完成';
    case 'navigation.start': return '打开搜索结果';
    case 'navigation.found': return '定位完成';
    case 'navigation.missing': return '定位未完成';
    case 'storage.reset': return '重新建立诊断记录';
    case 'storage.error': return '记录保存失败';
    case 'export.created': return '导出诊断文件';
    case 'runtime.error': return '运行异常';
    default: return '运行事件';
  }
}
export function diagnosticOperationLabel(value: string): string {
  switch (value) {
    case 'auth': return '登录服务';
    case 'search': return '日志搜索';
    case 'logs': return '学习日志';
    case 'notes': return '随记';
    case 'favorites': return '收藏';
    case 'stats': return '统计';
    case 'taxonomy': return '分类管理';
    case 'rag': return '问答';
    case 'capabilities': return '工作台连接';
    case 'materials': return '材料提取';
    case 'assets': return '附件';
    case 'backups': return '历史版本';
    case 'models': return '模型服务';
    case 'settings': return '应用设置';
    case 'diagnostics': return '诊断记录';
    case 'users': return '用户管理';
    case 'invitations': return '邀请';
    case 'admin': return '服务管理';
    case 'accounts': return '账号服务';
    case 'usage': return '模型额度';
    default: return '应用运行';
  }
}
