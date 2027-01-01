# Linux VM deployment

Use a dedicated x86-64 Linux VM with Docker Engine and Compose v2.
Use a current Ubuntu kernel with Landlock ABI 3 or newer and seccomp.
The judge must be able to trace its own child. Keep Docker's security
profile and capability drops in place. If the checks fail, change hosts or
fix the kernel configuration before allowing access.

1. Clone the reviewed branch on the VM. Keep port 3180 on loopback.
   Use the default DEMO_PORT. Restrict SSH to administrators. Allow inbound
   HTTP and HTTPS for the proxy. Never forward the database or Docker socket.
2. On an empty project run the local README steps, including the sandbox
   test. Use a disposable project for the worker-loss and outage tests.
   Check the generated student and instructor accounts separately. Back up
   the database and key volumes together before upgrades.
3. Point the team's DNS name to this VM. Ensure ports 80 and 443 are free.
   Set the actual hostname and start the HTTPS overlay from the same directory.

```sh
export JUDGEBOX_DOMAIN=judgebox.example.org
docker compose -f compose.yaml -f compose.vm.yaml config -q
docker compose -f compose.yaml -f compose.vm.yaml up -d --build --wait
curl --fail "https://$JUDGEBOX_DOMAIN/api/health"
docker compose -f compose.yaml -f compose.vm.yaml logs --tail 40 https judge
```

Replace the example domain. Caddy uses Linux host networking and proxies
only to 127.0.0.1:3180. The login rate limit is shared behind the proxy.
Use the same two compose files for shutdown and upgrades. Keep demo passwords
off screen and send only a designated student credential privately to the
examiner. A login gives access to that account's previous submissions.
Use synthetic examples and no personal information. This deployment is for
supervised evaluation. Review the host, resource limits, dependencies and
access controls independently before opening it to outside users.

Verify from another device. Publish a task, solve it, restart the app, reopen
the result and repeat the controlled proof on the VM. Record the job IDs,
wall time, CPU microseconds and peak KiB from the judge log. Add the actual URL,
measurements and 60–90 second video to the README. Save a recording for the
handbook's offline fallback. Never present local timings as VM evidence.
