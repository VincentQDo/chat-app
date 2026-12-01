<script lang="ts">
  import { resolve } from '$app/paths';
</script>

<main class="mx-auto grid min-h-dvh w-full max-w-sm content-center gap-4 p-6">
  <h1 class="text-3xl font-bold">Access denied</h1>
  <p>You do not have access to this page.</p>
  <a href={resolve('/signin')} class="link">Back to sign in</a>
</main>
