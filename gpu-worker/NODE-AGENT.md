# CloudPlay Linux Node Agent

The agent turns a Linux host you administer into a CloudPlay compute node. It uses Docker Engine to create restricted Alpine Linux containers. It does **not** create a full virtual machine, a graphical desktop, or a gaming GPU yet.

## Requirements

- A Linux host you own or administer.
- Docker Engine installed and running.
- Outbound HTTPS access to `cloudplay-gpu-check.onrender.com`.
- At least 1 CPU thread and 512 MB RAM available for each instance.

The agent needs access to the Docker daemon. Membership in the Docker group is effectively root access to that host, so do not run this on a computer you do not control.

## Enroll

1. In CloudPlay Cloud Manager, choose **Nodos → Registrar nodo**.
2. Select Linux and create the node.
3. Copy the one-time agent token shown by the browser. Keep it private.
4. On the Linux host, download the agent:

```sh
curl -fsSLo node_agent.py https://raw.githubusercontent.com/diogo53/Pagina-de-juegos2/main/gpu-worker/node_agent.py
```

5. Run it with the one-time token:

```sh
python3 node_agent.py --manager https://cloudplay-gpu-check.onrender.com --token 'PASTE_TOKEN_HERE'
```

Keep the process running. The node should appear online in the dashboard after its first successful poll.

## Create a Linux instance

In **Máquinas Linux**, choose the connected node and create an instance. The agent polls for signed tasks and creates an `alpine:3.21` container with:
- 1 vCPU limit
- 512 MB memory limit
- 128 process limit
- dropped Linux capabilities and no-new-privileges
- no privileged mode, host mounts, or published ports

The first image pull requires internet access from the node. Instances are terminal-only Alpine containers for this first milestone; desktop streaming, persistent disks, full VMs, Windows, and GPU acceleration are not implemented.

## Notes

- Do not publish the agent token or paste it into public repositories.
- The Render manager's current state file is temporary. It can be lost when the service restarts; durable database storage is a later milestone.
- The current Render GPU worker itself is not a Docker host and cannot create child machines. The agent must run on a separate Linux host with Docker.
