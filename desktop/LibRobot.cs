using System;
using System.IO;
using System.Drawing;
using System.Reflection;
using System.Threading.Tasks;
using System.Windows.Forms;
using Microsoft.Web.WebView2.Core;
using Microsoft.Web.WebView2.WinForms;

[assembly: AssemblyTitle("LibRobot")]
[assembly: AssemblyProduct("LibRobot")]
[assembly: AssemblyVersion("0.34.0.0")]
[assembly: AssemblyFileVersion("0.34.0.0")]

static class Program {
    internal static readonly string Home = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LibRobot");
    internal static bool Testing, Observe;
    internal static string TestLog;
    internal static byte[] Read(string name) {
        using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream(name)) {
            if (s == null) return null;
            using (var buffer = new MemoryStream()) {
                s.CopyTo(buffer);
                return buffer.ToArray();
            }
        }
    }
    static Assembly Resolve(object sender, ResolveEventArgs args) {
        string name = new AssemblyName(args.Name).Name;
        if (name != "Microsoft.Web.WebView2.Core" && name != "Microsoft.Web.WebView2.WinForms") return null;
        return Assembly.Load(Read(name + ".dll"));
    }
    internal static void Report(string message) {
        if (Testing) File.AppendAllText(TestLog, message+Environment.NewLine);
    }
    [STAThread]
    static int Main(string[] args) {
        Testing = Array.IndexOf(args,"--self-test") >= 0;
        Observe = !Testing && Array.IndexOf(args,"--observe") >= 0;
        AppDomain.CurrentDomain.AssemblyResolve += Resolve;
        try {
            Directory.CreateDirectory(Home);
            if (Testing) {
                TestLog=Path.Combine(Directory.GetCurrentDirectory(),"LibRobot-test.log");
                File.WriteAllText(TestLog,"LibRobot desktop self-test"+Environment.NewLine);
            }
            string loader=Path.Combine(Home,"runtime","1.0.2903.40");
            Directory.CreateDirectory(loader);
            string file=Path.Combine(loader,"WebView2Loader.dll");
            byte[] data=Read("WebView2Loader.dll");
            if (!File.Exists(file) || !System.Linq.Enumerable.SequenceEqual(data,File.ReadAllBytes(file))) File.WriteAllBytes(file,data);
            Application.EnableVisualStyles();
            Application.SetCompatibleTextRenderingDefault(false);
            Application.Run(new MainWindow(loader,!Testing && Array.IndexOf(args,"--industrial")<0));
            return Environment.ExitCode;
        } catch (Exception ex) {
            if(Testing) Report(ex.ToString());
            else MessageBox.Show(ex.Message,"LibRobot",MessageBoxButtons.OK,MessageBoxIcon.Error);
            return 1;
        }
    }
}

sealed class MainWindow : Form {
    const string Origin="https://librobot.invalid/";
    readonly WebView2 view=new WebView2();
    readonly bool joints;
    readonly Timer timeout=new Timer { Interval=45000 };
    public MainWindow(string loader,bool jointMode) {
        CoreWebView2Environment.SetLoaderDllFolderPath(loader);
        joints=jointMode;
        Text="LibRobot  ·  人形机器人工业作业仿真";
        Icon=Icon.ExtractAssociatedIcon(Application.ExecutablePath);
        BackColor=Color.FromArgb(12,14,17);
        StartPosition=FormStartPosition.CenterScreen;
        var area=Screen.PrimaryScreen.WorkingArea;
        ClientSize=new Size(Math.Min(1440,area.Width-60),Math.Min(900,area.Height-85));
        MinimumSize=new Size(790,610);
        if(Program.Testing) { ShowInTaskbar=false; Opacity=0; }
        view.Dock=DockStyle.Fill;
        view.DefaultBackgroundColor=BackColor;
        Controls.Add(view);
        Shown+=Start;
    }
    void Fail(Exception ex) {
        Environment.ExitCode=1;
        if(Program.Testing) Program.Report(ex.ToString());
        else MessageBox.Show("启动失败。请检查 Microsoft Edge WebView2 运行时。"+Environment.NewLine+ex.Message,"LibRobot");
        Close();
    }
    async void Start(object sender,EventArgs args) {
        try {
            if(Program.Testing){
                Environment.ExitCode=1;
                timeout.Tick+=(s,e)=>Fail(new TimeoutException("Desktop start timeout"));
                timeout.Start();
            }
            var env=await CoreWebView2Environment.CreateAsync(null,Path.Combine(Program.Home,Program.Testing?"TestProfile":"Profile"));
            await view.EnsureCoreWebView2Async(env);
            var web=view.CoreWebView2;
            web.Settings.IsStatusBarEnabled=false;
            web.Settings.AreHostObjectsAllowed=false;
            web.Settings.IsWebMessageEnabled=false;
            web.Settings.AreDevToolsEnabled=false;
            web.NewWindowRequested+=(s,e)=>{e.Handled=true;};
            web.NavigationStarting+=(s,e)=>{
                if(!e.Uri.StartsWith(Origin,StringComparison.Ordinal)) e.Cancel=true;
            };
            web.PermissionRequested+=(s,e)=>{
                e.SavesInProfile=false;
                e.State=CoreWebView2PermissionState.Deny;
                if(Program.Testing || e.PermissionKind!=CoreWebView2PermissionKind.Camera ||
                   new Uri(web.Source).GetLeftPart(UriPartial.Path)!=Origin+"observe.html")return;
                var deferral=e.GetDeferral();
                BeginInvoke((Action)(()=>{
                    try {
                        if(MessageBox.Show(this,"允许现场分析访问摄像头或采集卡的视频画面？不采集音频。","LibRobot",
                            MessageBoxButtons.YesNo, MessageBoxIcon.Question, MessageBoxDefaultButton.Button2)==DialogResult.Yes)
                            e.State=CoreWebView2PermissionState.Allow;
                    } finally {deferral.Complete();}
                }));
            };
            web.AddWebResourceRequestedFilter(Origin+"*",CoreWebView2WebResourceContext.All,CoreWebView2WebResourceRequestSourceKinds.All);
            web.WebResourceRequested+=(s,e)=>{
                string path=new Uri(e.Request.Uri).AbsolutePath.TrimStart('/');
                string mime;
                switch(Path.GetExtension(path)){
                    case ".html": mime="text/html";break;
                    case ".js": mime="application/javascript";break;
                    case ".css": mime="text/css";break;
                    case ".txt": mime="text/plain";break;
                    case ".wasm": mime="application/wasm";break;
                    case ".task": mime="application/octet-stream";break;
                    default: mime=null;break;
                }
                string policy=path=="pose-worker.js" ? "script-src 'self' 'wasm-unsafe-eval'; connect-src 'self';" : "connect-src 'none';";
                var body=mime==null?null:Program.Read("site/"+path);
                if(body==null) e.Response=env.CreateWebResourceResponse(new MemoryStream(),404,"Not Found","");
                else e.Response=env.CreateWebResourceResponse(new MemoryStream(body,false),200,"OK",
                    "Content-Type: "+mime+(mime.StartsWith("text/")?"; charset=utf-8":"")+"\r\nCache-Control: no-store\r\nContent-Security-Policy: default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; worker-src 'self'; "+policy+" object-src 'none'");
            };
            web.DownloadStarting+=(s,e)=>{
                var deferral=e.GetDeferral();
                BeginInvoke((Action)(()=>{
                    try {
                        using(var save=new SaveFileDialog()){
                            save.FileName=Path.GetFileName(e.ResultFilePath);
                            save.Filter="LibRobot 文件 |*.csv;*.json;*.xlsx|全部文件|*.*";
                            if(save.ShowDialog(this)==DialogResult.OK){e.ResultFilePath=save.FileName;e.Handled=true;}
                            else e.Cancel=true;
                        }
                    } finally {deferral.Complete();}
                }));
            };
            if(Program.Testing) web.NavigationCompleted+=Check;
            web.Navigate(Origin+(Program.Observe?"observe.html":joints?"index.html":"workcell.html"));
        } catch(Exception ex){Fail(ex);}
    }
    async void Check(object sender,CoreWebView2NavigationCompletedEventArgs e){
        try {
            if(!e.IsSuccess) throw new Exception(e.WebErrorStatus.ToString());
            var web=view.CoreWebView2;
            string code=web.Source.EndsWith("/observe.html")
                ? @"(()=>{
                    drawDemo(0);const a=pixels();drawDemo(2.7);
                    if(Observe.difference(a,pixels(),240,boxes[2])<.12)return 'bad regions';
                    $('start').click();$('finish').click();
                    return session.frames===1 && status==='done'?'OK offline observation':'bad controls';
                  })()"
                : web.Source.EndsWith("/workcell.html")
                ? @"(()=>{ if(!document.querySelector('.workrow'))return 'missing workflow';
                    const mode=document.querySelector('#space').textContent;
                    if(!window.CellCheck||!document.querySelector('#checkCell').onclick||
                       CellCheck.checker()(run.current,0,layout).length)return 'bad interference check';
                    document.querySelector('#batchOpen').click();
                    document.querySelector('#batchCount').value=3;
                    document.querySelector('#batchSet').click();
                    if(run.target!==3||Batch.forecast(run.plan,3).manual!==4)return 'bad batch';
                    const original=run;
                    $('lineOpen').click();
                    if(!$('lineLab').open||$('lineBody').hidden||!$('lineSeek').max)return 'bad line preview';
                    $('lineSeek').value=$('lineSeek').max;
                    $('lineSeek').dispatchEvent(new Event('input'));
                    if($('lfDone').textContent!=='3 / 3'||run!==original||run.events.length)return 'bad line isolation';
                    $('pickModes').lastElementChild.click();
                    if($('pickQueue').children.length!==3||$('pickRow').hidden||run!==original||run.events.length)return 'bad scheduling';
                    $('drillActions').firstElementChild.click();
                    if($('responseAck').hidden||!$('linePlay').disabled||$('drillLog').children.length!==1)return 'bad incident';
                    $('responseAck').click();
                    if($('linePlay').disabled||run!==original||run.events.length)return 'bad recovery';
                    $('lineClose').click();
                    $('moveBin').click();
                    if(!$('binDialog').open||$('binSelect').options.length!==2)return 'bad bin editor';
                    $('binX').value=1101;
                    $('binX').dispatchEvent(new Event('input'));
                    if(!$('binApply').disabled)return 'bad bin bounds';
                    $('binCancel').click();
                    if(run!==original||run.events.length||run.target!==3)return 'bad bin isolation';
                    if(Batch.forecast(Sheets.compile(Sheets.multistage()),3).stock.T2.qty!==3)return 'bad tree';
                    if(!window.PartEditor||Batch.forecast(Sheets.compile(Sheets.assembly()),3).stock.T1.qty!==3)return 'bad parts';
                    if(!window.ExcelJS||run.plan.mod!==17||run.plan.duration!==2.193)return 'bad MOD';
                    document.querySelector('#studioTab').click();
                    if(document.querySelectorAll('#actionRows tr').length!==6)return 'missing sheet';
                    document.querySelector('#closeStudio').click();
                    document.querySelector('#load').click();
                    document.querySelector('#sample').click();document.querySelector('#apply').click();
                    document.querySelector('#layoutTab').click();
                    document.querySelector('#resetLayout').click();
                    const input=document.querySelector('#dim-x');
                    input.value=0;input.dispatchEvent(new Event('change'));
                    if(!document.querySelector('#applyLayout').disabled)return 'overlap accepted';
                    input.value=460;input.dispatchEvent(new Event('change'));
                    document.querySelector('#applyLayout').click();
                    if(document.querySelector('#layout').open||layout.items[2].x!==460)return 'bad layout';
                    document.querySelector('#kinematics').click();
                    if(document.querySelector('#measure').hidden||!document.querySelector('#readings').textContent.includes('mm'))return 'bad arm data';
                    document.querySelector('#step').click();run.tick(3);
                    if(run.index!==1||run.status!=='paused')return 'bad step';
                    document.querySelector('#play').click();run.tick(3);
                    if(run.status!=='check')return 'bad gate';
                    if(currentPose().arms[0].fingers.digits.length!==5)return 'bad finger skeleton';
                    document.querySelector('#intervene').click();
                    document.querySelectorAll('#bodyParts button')[1].click();
                    const trim=document.querySelector('#trim-index');
                    trim.value=-8;trim.dispatchEvent(new Event('input'));
                    document.querySelector('#commitTune').click();
                    if(run.status!=='check'||run.correction.delta.left.index!==-8)return 'bad intervention';
                    document.querySelector('#release').click();
                    if(run.status!=='check'||run.correction!==null)return 'bad handover';
                    const held=run;
                    document.querySelector('#ieTab').click();
                    document.querySelector('.idea button').click();
                    document.querySelector('#doAdjust').click();
                    document.querySelector('#tryDraft').click();
                    if(run.plan.duration!==9.5||run.plan.steps.length!==5)return 'bad IE draft';
                    document.querySelector('#backToStudy').click();
                    document.querySelector('#cellTab').click();
                    if(run!==held||run.status!=='check')return 'bad IE restore';
                    document.querySelector('#reject').click();
                    if(run.status!=='rejected')return 'bad rejection';
                    document.querySelector('#edit').click();document.querySelector('#inspection').click();document.querySelector('#apply').click();
                    return !run.plan.hasHands&&run.plan.steps.length===3?'OK '+mode:'bad import';})()"
                : @"(()=>{
                    if(document.querySelectorAll('#joints .joint').length!==16)return 'missing joints';
                    if(Robot.axes.length!==31||!stability||!(stability.margin>0)||!document.querySelector('#compensate').checked)return 'missing rig';
                    if(viewer){
                        for(const side of ['1','2','3','4','5','0']){
                            const control=document.querySelector('#armView');
                            control.value=side;control.dispatchEvent(new Event('change'));
                            if(document.querySelector('#armReadout').hidden!==['0','4','5'].includes(side))return 'bad detail view';
                            if(document.querySelector('#legReadout').hidden!==(side!=='4'))return 'bad leg view';
                            if(document.querySelector('#neckAxes').hidden!==(side!=='5'))return 'bad head view';
                            if(side==='4'&&document.querySelectorAll('#links circle').length!==8)return 'missing sole corners';
                        }
                        if(!rig.joints[0].getObjectByName('Head')||!rig.joints[1].getObjectByName('Neck'))return 'missing head';
                        if(!rig.joints[11].getObjectByName('Thigh')||!rig.joints[15].getObjectByName('Shin')||
                           !rig.joints[16].getObjectByName('Foot'))return 'missing leg geometry';
                        if(!rig.joints[2].getObjectByName('Chest')||!rig.joints[4].getObjectByName('Pelvis')||
                           !rig.joints[5].getObjectByName('UpperArm')||!rig.joints[9].getObjectByName('Forearm')||
                           !rig.joints[10].getObjectByName('Palm'))return 'missing arm geometry';
                    }
                    const t=new BodyControl.Terminal();
                    t.start('挥手');
                    for(let i=0;i<200&&t.index===0;i++)t.tick(.02);
                    const wave=t.solve(new Kinematics.Rig());
                    if(t.index!==1||wave.points[7][1]<=wave.points[6][1])return 'bad wave';
                    for(let i=0;i<400&&t.active;i++)t.tick(.02);
                    if(t.status!=='done')return 'bad wave recovery';
                    t.start('右肩前举 70 度 + 右肘 90 度，保持 0.2 秒，站立');
                    for(let i=0;i<300&&t.active;i++)t.tick(.02);
                    if(t.status!=='done'||t.trace.length!==6||t.center.actual[6]!==30)return 'bad terminal';
                    t.start('前进 2 步');
                    for(let i=0;i<800&&t.active;i++)t.tick(.02);
                    if(t.status!=='done'||Math.abs(t.origin-.24)>1e-8)return 'bad gait';
                    document.querySelector('#worldButton').click();
                    if(!terminal.world||!document.querySelector('#links polyline'))return 'bad scene';
                    document.querySelector('#editScene').click();
                    if(!document.querySelector('#sceneEditor').open||!document.querySelector('#planBoard [data-index]'))return 'bad editor';
                    document.querySelector('#cancelPlan').click();
                    if(!MiniWorld.inspect(MiniWorld.home)[0].approach)return 'bad sensing';
                    $('missionOpen').click();
                    if(!$('mission').open||!$('missionRows').children.length)return 'missing mission editor';
                    $('missionClose').click();
                    const trial=new BodyControl.Terminal();trial.world=true;
                    const mission=new Mission.Runner(trial);
                    mission.start([{kind:'pick',part:'蓝件'},{kind:'check'},{kind:'place',part:'蓝件',to:'A区'}]);
                    for(let i=0;i<15000&&trial.active;i++){trial.tick(.04);mission.settle()}
                    if(mission.state!=='confirm'||!trial.carried)return 'bad mission checkpoint';
                    mission.confirm();
                    for(let i=0;i<15000&&trial.active;i++){trial.tick(.04);mission.settle()}
                    if(mission.state!=='done'||trial.parts[0].at!=='A区')return 'bad mission placement';
                    $('teachOpen').click();
                    if(!$('teachModal').open||$('teachRows').rows.length!==3||$('teachTest').disabled)return 'bad teaching';
                    $('teachClose').click();
                    t.world=true;t.start('前往 B 区');
                    for(let i=0;i<8000&&t.active;i++)t.tick(.04);
                    if(t.status!=='done'||Math.abs(t.position.x-2.15)>1e-8||Math.abs(t.position.z-1.2)>1e-8)return 'bad navigation';
                    const record=Teaching.parse(Teaching.sample()),clip=Teaching.clip(record,Teaching.windows(record)[0]);
                    const taught=Teaching.draft(clip,Handling.stations(t.layout).map(s=>s.name));
                    t.start(Teaching.commands(taught,t).text);
                    for(let i=0;i<16000&&t.active;i++)t.tick(.04);
                    if(t.status!=='done'||t.parts[0].at!=='A区')return 'bad handoff';
                    t.start('双手搬运蓝件到工作台');
                    for(let i=0;i<16000&&t.active;i++)t.tick(.04);
                    return t.status==='done'&&t.parts[0].at==='工作台'&&!t.carried?'OK missions + teaching + paired + pass + 30 axes + gait + world + editor + sensing + transfer '+(viewer?'3D':'2D'):'bad transfer';
                  })()";
            string result=await web.ExecuteScriptAsync(code);
            Program.Report(web.Source+" "+result);
            if(!result.StartsWith("\"OK ")) throw new Exception("Desktop validation failed");
            if(web.Source.EndsWith("/workcell.html"))web.Navigate(Origin+"index.html");
            else if(web.Source.EndsWith("/index.html")){
                await web.ExecuteScriptAsync("if(viewer)$('importRobot').click()");
                for(int i=0;i<40;i++){
                    await Task.Delay(100);
                    result=await web.ExecuteScriptAsync("!viewer?'2D':$('modelJoints').children.length===4?'OK':$('modelError').textContent");
                    if(result=="\"OK\""||result=="\"2D\"")break;
                }
                Program.Report("Robot model preview "+result);
                if(result!="\"OK\""&&result!="\"2D\"")throw new Exception("Robot import failed");
                web.Navigate(Origin+"observe.html");
            }
            else {
                // Generate three output-bin pulses in memory, then exercise the real import and decoder.
                await web.ExecuteScriptAsync(@"(()=>{
                    dirty=false;$('track').checked=true;
                    const c=document.createElement('canvas');c.width=320;c.height=180;
                    const g=c.getContext('2d'),stream=c.captureStream(20),chunks=[];
                    const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'});
                    recorder.ondataavailable=e=>chunks.push(e.data);
                    recorder.onstop=()=>{
                        stream.getTracks().forEach(track=>track.stop());
                        const dt=new DataTransfer();
                        dt.items.add(new File(chunks,'regions.webm',{type:'video/webm'}));
                        $('file').files=dt.files;
                        video.addEventListener('loadeddata',()=>$('start').click(),{once:true});
                        $('file').dispatchEvent(new Event('change'));
                    };
                    // Prime the capture surface and leave a black lead-in for encoder startup.
                    // Keep the three 500 ms pulses and 500 ms gaps unchanged.
                    g.fillStyle='black';g.fillRect(0,0,320,180);
                    recorder.start();
                    let frame=-20;
                    const timer=setInterval(()=>{
                        g.fillStyle='black';g.fillRect(0,0,320,180);
                        if(frame>=0&&frame%20>=10){g.fillStyle='white';g.fillRect(130,105,60,40)}
                        if(++frame===70){clearInterval(timer);recorder.stop()}
                    },50);
                })()");
                for(int i=0;i<120;i++){
                    await Task.Delay(140);
                    // The demo is already done while MediaRecorder is still collecting frames.
                    result=await web.ExecuteScriptAsync("mode==='file'&&status==='done'?JSON.stringify(session.events):mode+' '+status");
                    if(result.StartsWith("\"["))break;
                }
                Program.Report("WebM events "+result);
                Program.Report("WebM diagnostics "+await web.ExecuteScriptAsync(
                    "({source:mode,state:status,seconds:video.currentTime,decoded:video.getVideoPlaybackQuality().totalVideoFrames,samples:session?.frames,gaps:session?.segment,intervals:session?.runs})"));
                if(!result.Contains("[0,0,3]"))throw new Exception("Video analysis failed");
                result=await web.ExecuteScriptAsync("PoseUI.report()?.frames||0");
                Program.Report("Local inference frames "+result);
                if(Int32.Parse(result)<3)throw new Exception("Local pose inference failed");
                timeout.Stop();Environment.ExitCode=0;Program.Report("PASS");Close();
            }
        } catch(Exception ex){Fail(ex);}
    }
}
